import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import SystemProviderService from "@medusajs/payment/dist/providers/system"
import { createOrderWorkflow } from "@medusajs/medusa/core-flows"
import {
  ContainerRegistrationKeys,
  type FlagRouter,
} from "@medusajs/framework/utils"
import ArrivalEstimateFeatureFlag from "../../src/feature-flags/arrival-estimate"
import { fingerprintOf } from "../../src/workflows/delivery/delivery-feed"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"
import { DELIVERY_MODULE } from "../../src/modules/delivery"
import type DeliveryModuleService from "../../src/modules/delivery/service"
import { recordLatency } from "../../src/lib/latency-report"

jest.setTimeout(240000)

/**
 * The Customer's food-progress timeline (#147) reads only
 * `GET /store/orders/:id/progress`. These pin the public projection it
 * renders: recorded milestones with their real times, later steps left
 * unrecorded, and a cancellation with its separate refund outcome.
 */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_customer_order_progress_http",
  env: {
    JWT_SECRET: "ci-only-customer-order-progress-secret",
    REDIS_URL: "",
  },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const {
      operations,
      placePaidOrder,
      signInAsStaffOf,
      accept,
      startPreparation,
      markReady,
      progress,
      cancel,
    } = harness
    type Seeded = ReturnType<typeof harness.seeded>
    let customer: Seeded["customer"]
    let customerId: Seeded["customerId"]
    let regionId: Seeded["regionId"]
    let pizzeriaId: Seeded["pizzeriaId"]
    let staff: Awaited<ReturnType<typeof signInAsStaffOf>>
    beforeEach(async () => {
      ;({ customer, customerId, regionId, pizzeriaId } = harness.seeded())
      staff = await signInAsStaffOf(pizzeriaId, "mette@pizzeria.example")
    })
    afterEach(() => jest.restoreAllMocks())

    const progressOf = async (orderId: string) => {
      const read = await progress(customer, orderId)
      expect(read.status).toBe(200)
      return read.data.progress
    }

    it("shows each milestone at its recorded time and leaves every later step unrecorded", async () => {
      const order = await placePaidOrder(pizzeriaId)
      const placed_at = order.order_operation.placed_at
      const base = {
        order_id: order.id,
        placed_at,
        cancellation: null,
        refund: null,
        // Accepted work awaits an agent: no delivery milestone yet (#161).
        delivery: {
          assigned_at: null,
          picked_up_at: null,
          delivered_at: null,
          ended_at: null,
          outcome: null,
        },
      }

      const { accepted_at } = (await accept(staff.headers, order.id)).data.order
      expect(await progressOf(order.id)).toEqual({
        ...base,
        state: "accepted",
        accepted_at,
        preparation_started_at: null,
        ready_at: null,
        available_actions: [],
      })

      const { preparation_started_at } = (
        await startPreparation(staff.headers, order.id)
      ).data.order
      expect(await progressOf(order.id)).toEqual({
        ...base,
        state: "preparing",
        accepted_at,
        preparation_started_at,
        ready_at: null,
        available_actions: [],
      })

      const { ready_at } = (await markReady(staff.headers, order.id)).data.order
      const ready = await progress(customer, order.id)
      // Readiness is the last food fact: no agent, pickup, delivery or ETA.
      expect(ready.data).toEqual({
        progress: {
          ...base,
          state: "ready",
          accepted_at,
          preparation_started_at,
          ready_at,
          available_actions: [],
        },
        server_time: expect.any(String),
      })
      for (const [earlier, later] of [
        [placed_at, accepted_at],
        [accepted_at, preparation_started_at],
        [preparation_started_at, ready_at],
      ])
        expect(Date.parse(later)).toBeGreaterThanOrEqual(Date.parse(earlier))
    })

    describe("a cancelled Order", () => {
      it("keeps its placement, records no later milestone and shows a succeeded refund apart", async () => {
        const order = await placePaidOrder(pizzeriaId)
        expect((await cancel(customer, order.id)).status).toBe(200)

        expect(await progressOf(order.id)).toEqual({
          order_id: order.id,
          state: "cancelled",
          // Never accepted, so there was never a delivery.
          delivery: null,
          placed_at: order.order_operation.placed_at,
          accepted_at: null,
          preparation_started_at: null,
          ready_at: null,
          available_actions: [],
          cancellation: {
            category: "customer_cancelled",
            cancelled_at: expect.any(String),
            effective_at: expect.any(String),
          },
          refund: {
            status: "succeeded",
            amount_including_vat: expect.any(Number),
            currency_code: "dkk",
            // A Full refund: no share, nothing retained (#293).
            refund_percentage: null,
            retained_amount_including_vat: null,
            paid_amount_including_vat: null,
            last_attempted_at: expect.any(String),
            succeeded_at: expect.any(String),
          },
        })
        const tracking = await api.get(`/store/orders/${order.id}/tracking`, {
          headers: customer,
        })
        expect(tracking.data.progress.refund.status).toBe("succeeded")
        expect(tracking.data.progress.follow_up.status).toBe("settled")
      })

      it("shows a failed refund as still owed, without the provider's failure", async () => {
        jest
          .spyOn(SystemProviderService.prototype, "refundPayment")
          .mockRejectedValue(new Error("mock provider declined: secret-detail"))
        const order = await placePaidOrder(pizzeriaId)
        await cancel(customer, order.id)

        const shown = await progress(customer, order.id)

        expect(shown.data.progress).toMatchObject({
          state: "cancelled",
          placed_at: order.order_operation.placed_at,
          cancellation: { category: "customer_cancelled" },
          refund: { status: "failed", succeeded_at: null },
        })
        const body = JSON.stringify(shown.data)
        expect(body).not.toContain("secret-detail")
        expect(body).not.toContain("failure_code")
        const tracking = await api.get(`/store/orders/${order.id}/tracking`, {
          headers: customer,
        })
        expect(tracking.data.progress.refund.status).toBe("failed")
        expect(tracking.data.progress.follow_up.status).toBe("pending")
        expect(JSON.stringify(tracking.data)).not.toContain("last_attempted_at")
      })

      it("shows a refund still in progress as pending", async () => {
        const order = await placePaidOrder(pizzeriaId)
        await cancel(customer, order.id)
        // As an interrupted refund leaves it until recovery retries (#144).
        const [obligation] = await operations().listRefundObligations({
          order_id: order.id,
        })
        await operations().updateRefundObligations({
          id: obligation.id,
          status: "pending",
          succeeded_at: null,
        })

        expect((await progressOf(order.id)).refund).toMatchObject({
          status: "pending",
          succeeded_at: null,
        })
      })
    })

    it("shows the owning Customer a recorded failed delivery without private operational details", async () => {
      const order = await placePaidOrder(pizzeriaId)
      await accept(staff.headers, order.id)
      await startPreparation(staff.headers, order.id)
      const delivery =
        getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
      const [record] = await delivery.listIntendedDeliveries({
        order_id: order.id,
      })
      const endedAt = new Date("2026-01-01T12:00:00.000Z")
      await delivery.updateIntendedDeliveries({
        id: record.id,
        terminal_outcome: "failed",
        terminal_at: endedAt,
        terminal_by: "private-operator",
      })
      const read = await api.get(`/store/orders/${order.id}/tracking`, {
        headers: customer,
      })
      expect(read.data.progress.delivery).toMatchObject({
        outcome: "failed",
        ended_at: endedAt.toISOString(),
        delivered_at: null,
      })
      expect(read.data.progress.follow_up.status).toBe("settled")
      expect(JSON.stringify(read.data)).not.toContain("private-operator")
    })

    describe("the Arrival estimate (#307)", () => {
      const setArrivalEstimate = (on: boolean) =>
        getContainer()
          .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
          .setFlag(ArrivalEstimateFeatureFlag.key, on)
      beforeEach(() =>
        jest.useFakeTimers({
          now: new Date("2026-12-05T16:00:00.000Z"),
          doNotFake: [
            "nextTick",
            "setImmediate",
            "clearImmediate",
            "setInterval",
            "clearInterval",
            "setTimeout",
            "clearTimeout",
            "performance",
            "queueMicrotask",
          ],
        }),
      )
      afterEach(() => {
        setArrivalEstimate(false)
        jest.useRealTimers()
      })

      const tracking = async (orderId: string, headers = customer) =>
        api.get(`/store/orders/${orderId}/tracking`, {
          headers,
          validateStatus: () => true,
        })
      const deliveries = () =>
        getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
      /** Records Delivery facts directly, at known times. */
      const recordDelivery = async (
        order_id: string,
        facts: Record<string, unknown>,
      ) => {
        const [record] = await deliveries().listIntendedDeliveries({ order_id })
        await deliveries().updateIntendedDeliveries({ id: record.id, ...facts })
      }
      /**
       * An accepted Order whose acceptance is moved to a known time, with any
       * further operation facts recorded directly.
       */
      const acceptedAt = async (
        accepted_at: string,
        facts: Record<string, unknown> = {},
      ) => {
        const order = await placePaidOrder(pizzeriaId)
        await accept(staff.headers, order.id)
        const [record] = await operations().listOrderOperations({
          order_id: order.id,
        })
        await operations().updateOrderOperations({
          id: record.id,
          accepted_at: new Date(accepted_at),
          ...facts,
        })
        return order
      }

      it("is absent with the flag off, and switching it off restores the same change token", async () => {
        const order = await acceptedAt("2026-12-05T17:00:00.000Z")
        await recordDelivery(order.id, { trip_duration_s: 600 })

        const off = (await tracking(order.id)).data
        setArrivalEstimate(true)
        const on = (await tracking(order.id)).data
        setArrivalEstimate(false)
        const offAgain = (await tracking(order.id)).data

        expect(off.progress).not.toHaveProperty("arrival_estimate")
        expect(offAgain.progress).not.toHaveProperty("arrival_estimate")
        expect(on.progress.arrival_estimate).toMatchObject({
          status: "estimated",
        })
        expect(on.change_token).not.toBe(off.change_token)
        expect(offAgain.change_token).toBe(off.change_token)
        // The token still covers exactly what the read shows, as before (#215).
        expect(off.change_token).toBe(
          fingerprintOf([
            JSON.stringify({ order: off.order, progress: off.progress }),
          ]),
        )
      })

      it("shows a window from platform defaults that moves only when a milestone is recorded", async () => {
        setArrivalEstimate(true)
        const order = await acceptedAt("2026-12-05T17:00:00.000Z")
        await recordDelivery(order.id, { trip_duration_s: 600 })

        const first = (await tracking(order.id)).data
        expect(first.progress.arrival_estimate).toEqual({
          status: "estimated",
          earliest: "2026-12-05T17:35:00.000Z",
          latest: "2026-12-05T17:45:00.000Z",
          basis: "platform_defaults",
        })
        expect((await tracking(order.id)).data.change_token).toBe(
          first.change_token,
        )

        await recordDelivery(order.id, {
          picked_up_at: new Date("2026-12-05T17:50:00.000Z"),
        })
        const picked = (await tracking(order.id)).data
        expect(picked.progress.arrival_estimate).toEqual({
          status: "estimated",
          earliest: "2026-12-05T18:00:00.000Z",
          latest: "2026-12-05T18:10:00.000Z",
          basis: "platform_defaults",
        })
        expect(picked.change_token).not.toBe(first.change_token)

        await recordDelivery(order.id, {
          arrived_at: new Date("2026-12-05T18:01:00.000Z"),
        })
        const arrived = (await tracking(order.id)).data
        expect(arrived.progress.arrival_estimate).toBeNull()
        expect(JSON.stringify(arrived)).not.toContain("18:01:00")
      })

      it("returns a late estimate and changes the token after the window", async () => {
        setArrivalEstimate(true)
        const order = await acceptedAt("2026-12-05T17:00:00.000Z")
        await recordDelivery(order.id, { trip_duration_s: 600 })
        jest.setSystemTime(new Date("2026-12-05T17:45:00.000Z"))
        const atLatest = (await tracking(order.id)).data
        jest.setSystemTime(new Date("2026-12-05T17:45:00.001Z"))
        const late = (await tracking(order.id)).data
        expect(atLatest.progress.arrival_estimate.status).toBe("estimated")
        expect(late.progress.arrival_estimate).toEqual({
          ...atLatest.progress.arrival_estimate,
          status: "late",
        })
        expect(late.change_token).not.toBe(atLatest.change_token)
      })

      it("is unavailable without a route duration, and the timeline keeps working", async () => {
        setArrivalEstimate(true)
        const order = await acceptedAt("2026-12-05T17:00:00.000Z")

        const { data } = await tracking(order.id)

        expect(data.progress).toMatchObject({
          state: "accepted",
          accepted_at: "2026-12-05T17:00:00.000Z",
          arrival_estimate: {
            status: "unavailable",
            earliest: null,
            latest: null,
            basis: "platform_defaults",
          },
        })
      })

      it("is not shown before acceptance, for a Scheduled Order, after cancellation or after a failed Delivery", async () => {
        setArrivalEstimate(true)
        const estimateOf = async (orderId: string) =>
          (await tracking(orderId)).data.progress.arrival_estimate

        const waiting = await placePaidOrder(pizzeriaId)
        expect(await estimateOf(waiting.id)).toBeNull()

        const scheduled = await acceptedAt("2026-12-05T17:00:00.000Z", {
          requested_delivery_at: new Date("2026-12-05T18:30:00.000Z"),
        })
        await recordDelivery(scheduled.id, { trip_duration_s: 600 })
        const scheduledRead = (await tracking(scheduled.id)).data.progress
        expect(scheduledRead.requested_delivery_at).toBe(
          "2026-12-05T18:30:00.000Z",
        )
        expect(scheduledRead.arrival_estimate).toBeNull()

        const cancelled = await acceptedAt("2026-12-05T17:00:00.000Z", {
          state: "cancelled",
          cancelled_at: new Date("2026-12-05T17:10:00.000Z"),
          cancellation_category: "operator_cancelled",
        })
        await recordDelivery(cancelled.id, { trip_duration_s: 600 })
        expect(await estimateOf(cancelled.id)).toBeNull()

        const failed = await acceptedAt("2026-12-05T17:00:00.000Z")
        await recordDelivery(failed.id, {
          trip_duration_s: 600,
          terminal_outcome: "failed",
          terminal_at: new Date("2026-12-05T17:40:00.000Z"),
          terminal_by: "system",
        })
        expect(await estimateOf(failed.id)).toBeNull()
      })

      describe("from the Restaurant's own recent pace (#308)", () => {
        const MINUTE = 60_000
        const DAY = 24 * 60 * MINUTE
        const ANCHOR = "2026-12-05T17:00:00.000Z"
        let sequence = 0
        /** The minutes each phase took, from acceptance to pickup. */
        type Phases = { start: number; cook: number; pickup: number }

        /**
         * Delivered Orders of the Restaurant as history holds them, each
         * handed over a day before the estimated Order's acceptance unless
         * `facts` says otherwise.
         */
        const recordHistory = (
          phases: Phases[],
          facts: Record<string, unknown> = {},
        ) => {
          const accepted = Date.parse(ANCHOR) - DAY
          return operations().createOrderOperations(
            phases.map(({ start, cook, pickup }) => {
              const started = accepted + start * MINUTE
              const ready = started + cook * MINUTE
              const picked = ready + pickup * MINUTE
              return {
                order_id: `order_history_${++sequence}`,
                restaurant_id: pizzeriaId,
                state: "ready" as const,
                accepted_at: new Date(accepted),
                preparation_started_at: new Date(started),
                ready_at: new Date(ready),
                delivery_picked_up_at: new Date(picked),
                delivery_outcome: "delivered" as const,
                delivery_ended_at: new Date(picked + 10 * MINUTE),
                ...facts,
              }
            }),
          )
        }
        /**
         * Medians 2, 8 and 5 minutes. The 80th percentile of five values
         * is a fifth of the way from the fourth to the fifth: 4, 15 and 11.
         */
        const FIVE: Phases[] = [
          { start: 1, cook: 6, pickup: 3 },
          { start: 1, cook: 7, pickup: 4 },
          { start: 2, cook: 8, pickup: 5 },
          { start: 3, cook: 14, pickup: 10 },
          { start: 8, cook: 19, pickup: 15 },
        ]
        // The statistics are kept for five minutes per Restaurant and time,
        // and every test restores the same Restaurant, so each estimated
        // Order is accepted in a five minutes of its own, from 18:05 on and
        // so clear of the milestones the tests above record.
        let step = 0
        let accepted: Date
        const estimateAfterHistory = async () => {
          const order = await acceptedAt(accepted.toISOString())
          await recordDelivery(order.id, { trip_duration_s: 600 })
          const { arrival_estimate } = (await tracking(order.id)).data.progress
          const minutesAfter = (time: string) =>
            (Date.parse(time) - accepted.getTime()) / MINUTE
          return {
            basis: arrival_estimate.basis,
            earliest: minutesAfter(arrival_estimate.earliest),
            latest: minutesAfter(arrival_estimate.latest),
          }
        }
        const fromDefaults = {
          basis: "platform_defaults",
          earliest: 35,
          latest: 45,
        }
        beforeEach(() => {
          setArrivalEstimate(true)
          accepted = new Date(Date.parse(ANCHOR) + (60 + ++step * 5) * MINUTE)
        })

        it("uses medians and 80th percentiles with five delivered Orders", async () => {
          await recordHistory(FIVE)

          // 2 + 8 + 5 + 10 min trip, and 4 + 15 + 11 + 10 min trip.
          expect(await estimateAfterHistory()).toEqual({
            basis: "restaurant_history",
            earliest: 25,
            latest: 40,
          })
        })

        it("uses platform defaults with four delivered Orders", async () => {
          await recordHistory(FIVE.slice(0, 4))

          expect(await estimateAfterHistory()).toEqual(fromDefaults)
        })

        it.each<{ facts: () => Record<string, unknown>; reason: string }>([
          {
            facts: () => ({ requested_delivery_at: new Date(ANCHOR) }),
            reason: "EP Scheduled Orders are left out",
          },
          {
            facts: () => ({
              delivery_ended_at: new Date(accepted.getTime() - 30 * DAY - 1),
            }),
            reason:
              "BVA Orders delivered a millisecond over 30 days before are left out",
          },
          {
            facts: () => ({ delivery_ended_at: accepted }),
            reason: "BVA Orders delivered at the milestone itself are left out",
          },
          {
            facts: () => ({ delivery_outcome: "not_delivered" }),
            reason: "EP Orders that were not delivered are left out",
          },
          {
            facts: () => ({ restaurant_id: "res_another" }),
            reason: "EP another Restaurant's Orders are left out",
          },
        ])("$reason", async ({ facts }) => {
          await recordHistory(FIVE.slice(0, 4))
          await recordHistory(FIVE, facts())

          expect(await estimateAfterHistory()).toEqual(fromDefaults)
        })

        it.each<{ ended: () => number; reason: string }>([
          {
            ended: () => accepted.getTime() - 30 * DAY,
            reason: "BVA Orders delivered exactly 30 days before count",
          },
          {
            ended: () => accepted.getTime() - 1,
            reason: "BVA Orders delivered a millisecond before count",
          },
        ])("$reason", async ({ ended }) => {
          await recordHistory(FIVE, { delivery_ended_at: new Date(ended()) })

          expect((await estimateAfterHistory()).basis).toBe(
            "restaurant_history",
          )
        })

        it("uses a phase's default when fewer than five Orders recorded it", async () => {
          await recordHistory(FIVE.slice(0, 1), {
            preparation_started_at: null,
          })
          await recordHistory(FIVE.slice(1))

          // Both preparation phases have four samples: 3 + 12 + 5 + 10 min
          // trip = 30, and 3 + 12 + 11 + 10 = 36.
          expect(await estimateAfterHistory()).toEqual({
            basis: "restaurant_history",
            earliest: 30,
            latest: 40,
          })
        })

        it("keeps its window when the Restaurant delivers more Orders before the next milestone", async () => {
          await recordHistory(FIVE)
          const accepted = "2026-12-05T20:00:00.000Z"
          const order = await acceptedAt(accepted)
          await recordDelivery(order.id, { trip_duration_s: 600 })
          const before = (await tracking(order.id)).data

          const slow = { start: 30, cook: 60, pickup: 60 }
          await recordHistory(Array(10).fill(slow), {
            delivery_ended_at: new Date("2026-12-05T20:01:00.000Z"),
          })
          // Past the memo's five minutes, so the statistics are read again.
          const later = Date.now() + 6 * MINUTE
          jest.spyOn(Date, "now").mockReturnValue(later)
          const after = (await tracking(order.id)).data

          expect(after.progress.arrival_estimate).toEqual(
            before.progress.arrival_estimate,
          )
          expect(after.change_token).toBe(before.change_token)
        })

        it("reads the statistics in one query an index serves, however often the page rereads", async () => {
          await recordHistory(FIVE)
          const knex = getContainer().resolve(
            ContainerRegistrationKeys.PG_CONNECTION,
          )
          const seen: { sql: string; bindings: unknown[] }[] = []
          const capture = (query: { sql: string; bindings: unknown[] }) => {
            if (/percentile_cont/.test(query.sql)) seen.push(query)
          }
          const order = await acceptedAt("2026-12-05T21:00:00.000Z")
          knex.on("query", capture)
          try {
            for (let read = 0; read < 3; read++) await tracking(order.id)
          } finally {
            knex.removeListener("query", capture)
          }

          expect(seen).toHaveLength(1)
          const [{ sql, bindings }] = seen
          // A long history, so the 30 days are a small share of the
          // Restaurant's Orders, and the other Restaurants' of those 30 days.
          await recordHistory(Array(100).fill(FIVE).flat(), {
            delivery_ended_at: new Date(Date.parse(ANCHOR) - 90 * DAY),
          })
          await recordHistory(Array(100).fill(FIVE).flat(), {
            restaurant_id: "res_another",
          })
          await knex.raw("analyze order_operation")
          const plan = (await knex.transaction(async (trx) => {
            await trx.raw("set local enable_seqscan = off")
            return trx.raw(
              `explain ${sql.replace(/\$\d+/g, "?")}`,
              bindings as never,
            )
          })) as unknown as { rows: Record<string, string>[] }
          expect(plan.rows.map((row) => row["QUERY PLAN"]).join("\n")).toMatch(
            /IDX_order_operation_restaurant_id_delivery_ended_at/,
          )
        })

        it("serves twenty simultaneous tracking journeys with at least 95% of reads within two seconds", async () => {
          await recordHistory(Array(100).fill(FIVE).flat())
          const orders: { id: string }[] = []
          for (let i = 0; i < 5; i++) {
            // Each in a five minutes of its own, so each reads statistics.
            const order = await acceptedAt(`2026-12-05T22:${i}5:00.000Z`)
            await recordDelivery(order.id, { trip_duration_s: 600 })
            orders.push(order)
          }
          const durations = (
            await Promise.all(
              Array.from({ length: 20 }, async (_, i) => {
                const timed: number[] = []
                // Opening the Order page and two rereads.
                for (let read = 0; read < 3; read++) {
                  const start = performance.now()
                  const { status, data } = await tracking(orders[i % 5].id)
                  timed.push(performance.now() - start)
                  expect(status).toBe(200)
                  expect(data.progress.arrival_estimate.basis).toBe(
                    "restaurant_history",
                  )
                }
                return timed
              }),
            )
          ).flat()
          expect(
            recordLatency(
              "Customer Order tracking with the Arrival estimate",
              durations,
            ).shareWithin(2000),
          ).toBeGreaterThanOrEqual(0.95)
        })
      })

      it("is refused to another Customer as before", async () => {
        setArrivalEstimate(true)
        const order = await acceptedAt("2026-12-05T17:00:00.000Z")
        await recordDelivery(order.id, { trip_duration_s: 600 })
        const other = await harness.registerCustomer(
          "arrival-estimate-other@example.test",
        )

        const read = await tracking(order.id, other.headers)

        expect(read.status).toBe(404)
        expect(JSON.stringify(read.data)).not.toContain("arrival_estimate")
      })
    })

    it("hides a provisional Order from an unfinished checkout", async () => {
      const { result: provisional } = await createOrderWorkflow(
        getContainer(),
      ).run({
        input: {
          region_id: regionId,
          customer_id: customerId,
          email: "orders-customer@example.test",
          currency_code: "dkk",
          metadata: { mtogo_checkout_review: { version: 1 } },
          items: [{ title: "Provisional", quantity: 1, unit_price: 100 }],
        },
      })

      const read = await progress(customer, provisional.id)

      expect(read.status).toBe(404)
      expect(JSON.stringify(read.data)).not.toContain("Provisional")
    })

    it("names the Order's Restaurant on request, so the page can show the dishes' menu photos", async () => {
      const order = await placePaidOrder(pizzeriaId)

      const plain = await api.get(`/store/orders/${order.id}`, {
        headers: customer,
      })
      const named = await api.get(`/store/orders/${order.id}`, {
        headers: customer,
        params: { fields: "+restaurant.id,*items" },
      })

      expect(plain.data.order.restaurant).toBeUndefined()
      expect(named.status).toBe(200)
      expect(named.data.order.restaurant).toEqual({ id: pizzeriaId })
      // Only the id: no staff, address or other Restaurant record details.
      expect(Object.keys(named.data.order.restaurant)).toEqual(["id"])
    })

    it("serves twenty simultaneous Order-page journeys with at least 95% of reads within two seconds", async () => {
      const orders: { id: string }[] = []
      for (let i = 0; i < 5; i++) orders.push(await placePaidOrder(pizzeriaId))
      const timed = async (read: () => Promise<{ status: number }>) => {
        const start = performance.now()
        expect((await read()).status).toBe(200)
        return performance.now() - start
      }
      // A journey opens the Order page and then refreshes its progress.
      const durations = (
        await Promise.all(
          Array.from({ length: 20 }, async (_, i) => {
            const id = orders[i % 5].id
            return [
              await timed(() =>
                api.get(`/store/orders/${id}`, { headers: customer }),
              ),
              await timed(() => progress(customer, id)),
              await timed(() => progress(customer, id)),
            ]
          }),
        )
      ).flat()
      // Detail + 2 progress reads, 5 Orders.
      expect(
        recordLatency("Customer Order progress", durations).shareWithin(2000),
      ).toBeGreaterThanOrEqual(0.95)
    })
  },
})
