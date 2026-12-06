import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import type { SettingsTypes } from "@medusajs/framework/types"
import SystemProviderService from "@medusajs/payment/dist/providers/system"
import { DELIVERY_MODULE } from "../../src/modules/delivery"
import type DeliveryModuleService from "../../src/modules/delivery/service"
import { FEEDBACK_MODULE } from "../../src/modules/feedback"
import type FeedbackModuleService from "../../src/modules/feedback/service"
import syncOperationsNavigation from "../../src/jobs/sync-operations-navigation"
import { recoverDeliveryAttentionWorkflow } from "../../src/workflows/delivery/attention"
import { readAdminOperationsWorkflow } from "../../src/workflows/operations-monitoring"
import type { OperationsRange } from "../../src/workflows/operations-monitoring/volume"
import { RESTAURANT_MODULE } from "../../src/modules/restaurant"
import type RestaurantModuleService from "../../src/modules/restaurant/service"
import { revokeRestaurantStaffWorkflow } from "../../src/workflows/restaurant-staff"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"

jest.setTimeout(300000)

const MINUTE = 60 * 1000

type Stage = { stage: string; count: number }

/**
 * #259: MTOGO operators see Open Orders by stage on the Admin Operations
 * page. An Open Order is not cancelled and has no delivery outcome; its
 * stage comes from the kitchen state, the copied assignment and the copied
 * pickup.
 */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_admin_operations_http",
  env: { JWT_SECRET: "ci-only-admin-operations-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const {
      placePaidOrder,
      signInAsStaffOf,
      accept,
      reject,
      startPreparation,
      markReady,
      operations,
    } = harness
    let admin: Record<string, string>
    let customer: Record<string, string>
    let pizzeriaId: string
    let staff: Record<string, string>

    beforeEach(async () => {
      ;({ admin, customer, pizzeriaId } = harness.seeded())
      staff = (
        await signInAsStaffOf(
          pizzeriaId,
          `admin-operations-${Date.now()}@example.test`,
        )
      ).headers
    })

    const delivery = () =>
      getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
    let agents = 0
    const agentFor = async () => {
      agents += 1
      const agent = await delivery().createDeliveryAgents({
        name: `Admin operations agent ${agents}`,
        email: `admin-operations-agent-${agents}@example.test`,
        status: "authorized",
        invited_by: "operator",
      })
      await delivery().createDeliveryAgentAreas([
        { agent_id: agent.id, postal_code: "2200" },
      ])
      const token = generateJwtToken(
        {
          actor_id: agent.id,
          actor_type: "delivery_agent",
          auth_identity_id: "auth_test",
        },
        {
          secret: getContainer().resolve(
            ContainerRegistrationKeys.CONFIG_MODULE,
          ).projectConfig.http.jwtSecret,
          expiresIn: "1h",
        },
      )
      return { id: agent.id, headers: { authorization: `Bearer ${token}` } }
    }
    let requests = 0
    const post = (path: string, headers: Record<string, string>, body = {}) =>
      api.post(
        path,
        { request_id: `admin-operations-${++requests}`, ...body },
        { headers, validateStatus: () => true },
      )
    const read = (headers: Record<string, string> = admin) =>
      api.get("/admin/operations", { headers, validateStatus: () => true })

    const accepted = async () => {
      const order = await placePaidOrder(pizzeriaId)
      expect((await accept(staff, order.id)).status).toBe(200)
      return order
    }
    const preparing = async () => {
      const order = await accepted()
      expect((await startPreparation(staff, order.id)).status).toBe(200)
      return order
    }
    const ready = async () => {
      const order = await preparing()
      expect((await markReady(staff, order.id)).status).toBe(200)
      return order
    }
    const claimedAndReady = async () => {
      const order = await accepted()
      const agent = await agentFor()
      const claim = `/partner/delivery-agent/available/${order.id}/claim`
      expect((await post(claim, agent.headers)).status).toBe(200)
      expect((await startPreparation(staff, order.id)).status).toBe(200)
      expect((await markReady(staff, order.id)).status).toBe(200)
      return { order, agent }
    }
    const pickedUp = async () => {
      const { order, agent } = await claimedAndReady()
      const pickup = `/partner/deliveries/${order.id}/pickup`
      expect((await post(pickup, agent.headers)).status).toBe(200)
      return { order, agent }
    }
    const delivered = async () => {
      const { order, agent } = await pickedUp()
      const handover = `/partner/deliveries/${order.id}/deliver`
      expect((await post(handover, agent.headers)).status).toBe(200)
      return order
    }

    /**
     * An accepted, unassigned delivery whose recorded acceptance, and so its
     * Release time, lies `minutes` before now, with the claim and attention
     * deadlines the Release time derives moved with it.
     */
    const acceptedMinutesAgo = async (minutes: number) => {
      const order = await accepted()
      const acceptedAt = Date.now() - minutes * MINUTE
      const [record] = await delivery().listIntendedDeliveries({
        order_id: order.id,
      })
      await delivery().updateIntendedDeliveries({
        id: record.id,
        accepted_at: new Date(acceptedAt),
        release_at: new Date(acceptedAt),
        claim_deadline: new Date(acceptedAt + 30 * MINUTE),
      })
      const [owed] = await delivery().listDeliveryAttentions({
        order_id: order.id,
        type: "unassigned",
      })
      await delivery().updateDeliveryAttentions({
        id: owed.id,
        due_at: new Date(acceptedAt + 10 * MINUTE),
      })
      return order
    }
    /** The production attention sweep, at the current time. */
    const sweep = () =>
      recoverDeliveryAttentionWorkflow(getContainer()).run({
        input: { now: new Date().toISOString() },
      })
    const reportProblem = (
      orderId: string,
      agentHeaders: Record<string, string>,
    ) =>
      api.post(
        `/partner/deliveries/${orderId}/problem-report`,
        { category: "food_missing_or_wrong" },
        { headers: agentHeaders, validateStatus: () => true },
      )

    /** A Restaurant that exists but has no Orders. */
    const restaurantWithoutOrders = async () =>
      (
        await getContainer()
          .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
          .createRestaurants({
            name: "Operations fixture without Orders",
            address_street: "Test 1",
            address_postal_code: "2200",
            address_city: "København N",
            contact_phone: "12345678",
            contact_email: "operations@example.test",
            pickup_address_key: "operations:without-orders",
          })
      ).id

    const stagesOf = (body: { open_orders: { stages: Stage[] } }) =>
      Object.fromEntries(
        body.open_orders.stages.map(({ stage, count }) => [stage, count]),
      )

    it("counts one Open Order in each stage and leaves out the cancelled and delivered Orders", async () => {
      await placePaidOrder(pizzeriaId)
      await preparing()
      await ready()
      await claimedAndReady()
      await pickedUp()
      const cancelled = await placePaidOrder(pizzeriaId)
      expect((await reject(staff, cancelled.id)).status).toBe(200)
      await delivered()

      const before = Date.now()
      const response = await read()
      expect(response.status).toBe(200)
      expect(response.data.open_orders.total).toBe(5)
      expect(stagesOf(response.data)).toEqual({
        awaiting_acceptance: 1,
        accepted_or_preparing: 1,
        ready_unassigned: 1,
        assigned_not_picked_up: 1,
        picked_up: 1,
      })
      // The moment the figures were calculated for, close to the request.
      const asOf = Date.parse(response.data.as_of)
      expect(asOf).toBeGreaterThanOrEqual(before - 1000)
      expect(asOf).toBeLessThanOrEqual(Date.now())
      expect(response.data.scope).toEqual({ type: "platform" })
    })

    it("names every stage, in order, with zero when no Order is open", async () => {
      const response = await read()
      expect(response.status).toBe(200)
      expect(response.data.open_orders).toEqual({
        period: { at: response.data.as_of },
        total: 0,
        stages: [
          { stage: "awaiting_acceptance", count: 0 },
          { stage: "accepted_or_preparing", count: 0 },
          { stage: "ready_unassigned", count: 0 },
          { stage: "assigned_not_picked_up", count: 0 },
          { stage: "picked_up", count: 0 },
        ],
        exclusions: [],
      })
    })

    it("counts an Order an operator assigned as assigned once it is ready", async () => {
      const order = await accepted()
      const agent = await agentFor()
      const assigned = await post(
        `/admin/deliveries/${order.id}/assign`,
        admin,
        { agent_id: agent.id },
      )
      expect(assigned.status).toBe(200)
      expect(stagesOf((await read()).data).accepted_or_preparing).toBe(1)
      expect((await startPreparation(staff, order.id)).status).toBe(200)
      expect((await markReady(staff, order.id)).status).toBe(200)

      const stages = stagesOf((await read()).data)
      expect(stages.assigned_not_picked_up).toBe(1)
      expect(stages.ready_unassigned).toBe(0)
    })

    it("counts a legacy Order without a placement time as open while it has not ended", async () => {
      const order = await preparing()
      const [record] = await operations().listOrderOperations({
        order_id: order.id,
      })
      await operations().updateOrderOperations({
        id: record.id,
        placed_at: null,
        acceptance_deadline: null,
      })

      const response = await read()
      expect(response.data.open_orders.total).toBe(1)
      expect(stagesOf(response.data).accepted_or_preparing).toBe(1)
    })

    describe("unassigned deliveries and attention (#260)", () => {
      it("counts 2 unassigned, 1 waiting over 10 minutes, and leaves assigned work out", async () => {
        await acceptedMinutesAgo(12)
        await accepted()
        await claimedAndReady()

        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.unassigned_deliveries).toEqual({
          period: { at: response.data.as_of },
          total: 2,
          waiting_over_ten_minutes: 1,
          exclusions: [],
        })
      })

      it.each([
        {
          minutes: 9,
          waiting: 0,
          reason: "BVA: one minute inside ten minutes does not wait over",
        },
        {
          minutes: 10,
          waiting: 0,
          reason: "BVA: exactly ten minutes is not over ten minutes",
        },
        {
          minutes: 11,
          waiting: 1,
          reason: "BVA: one minute past ten minutes waits over",
        },
      ])("$reason", async ({ minutes, waiting }) => {
        const order = await accepted()
        const [record] = await delivery().listIntendedDeliveries({
          order_id: order.id,
        })
        const acceptedAt = new Date(record.accepted_at).getTime()
        const { result } = await readAdminOperationsWorkflow(
          getContainer(),
        ).run({
          input: {
            scope: { type: "platform" },
            now: new Date(acceptedAt + minutes * MINUTE).toISOString(),
          },
        })
        expect(result.unassigned_deliveries).toMatchObject({
          total: 1,
          waiting_over_ten_minutes: waiting,
        })
      })

      it("counts raised attention by type, marks the unassigned item as the Order waiting over 10 minutes, and agrees with the deliveries page", async () => {
        const waiting = await acceptedMinutesAgo(12)
        // Accepted five minutes ago: its unassigned attention is not due.
        await acceptedMinutesAgo(5)
        await sweep()
        const { order: reported, agent } = await claimedAndReady()
        expect((await reportProblem(reported.id, agent.headers)).status).toBe(
          201,
        )
        // A problem on an Order handed over since is no longer outstanding.
        const { order: ended, agent: deliverer } = await pickedUp()
        expect((await reportProblem(ended.id, deliverer.headers)).status).toBe(
          201,
        )
        const handover = `/partner/deliveries/${ended.id}/deliver`
        expect((await post(handover, deliverer.headers)).status).toBe(200)

        const response = await read()
        const counts = Object.fromEntries(
          response.data.attention.types.map(
            ({ type, count }: { type: string; count: number }) => [type, count],
          ),
        )
        expect(counts).toEqual({
          unassigned: 1,
          access_revoked: 0,
          assigned_without_pickup: 0,
          in_transit_without_delivery: 0,
          arrived_without_handover: 0,
          agent_reported_problem: 1,
        })
        expect(response.data.attention.total).toBe(2)
        expect(response.data.attention.types[0]).toEqual({
          type: "unassigned",
          count: 1,
          waiting_unassigned_orders: 1,
        })
        expect(response.data.unassigned_deliveries).toMatchObject({
          total: 2,
          waiting_over_ten_minutes: 1,
        })

        // The same definitions as the #49 list, so the numbers never disagree.
        const list = await api.get("/admin/deliveries/attention", {
          headers: admin,
        })
        expect(list.data.attention).toHaveLength(2)
        expect(
          list.data.attention.find(
            ({ type }: { type: string }) => type === "unassigned",
          ).order_id,
        ).toBe(waiting.id)
      })
    })

    describe("unresolved Full refunds (#260)", () => {
      afterEach(() => jest.restoreAllMocks())
      const providerRefunds = () =>
        jest.spyOn(SystemProviderService.prototype, "refundPayment")
      const statusOf = async (order_id: string) =>
        (await operations().listRefundObligations({ order_id }))[0]?.status

      it("counts 1 pending and 1 failed Full refund and leaves the succeeded one out", async () => {
        // The minute-by-minute recovery job must not settle the deliberately
        // pending refund before it is counted.
        const service = operations()
        const listObligations = service.listRefundObligations.bind(service)
        jest
          .spyOn(service, "listRefundObligations")
          .mockImplementation((filters, options, context) =>
            filters?.status === "pending" && !filters.order_id
              ? Promise.resolve([])
              : listObligations(filters, options, context),
          )

        const succeeded = await placePaidOrder(pizzeriaId)
        expect((await reject(staff, succeeded.id)).status).toBe(200)
        expect(await statusOf(succeeded.id)).toBe("succeeded")

        const failed = await placePaidOrder(pizzeriaId)
        const declined = providerRefunds().mockRejectedValue(
          new Error("mock provider declined"),
        )
        expect((await reject(staff, failed.id)).status).toBe(200)
        declined.mockRestore()
        expect(await statusOf(failed.id)).toBe("failed")

        // The process stops before the attempt records its outcome.
        const pending = await placePaidOrder(pizzeriaId)
        const update = service.updateRefundObligations.bind(service)
        const lost = jest
          .spyOn(service, "updateRefundObligations")
          .mockImplementation(((data: {
            status?: string
            selector?: unknown
          }) =>
            data.selector || data.status === "pending"
              ? update(data as never)
              : Promise.reject(new Error("process stopped"))) as never)
        expect((await reject(staff, pending.id)).status).toBe(200)
        lost.mockRestore()
        expect(await statusOf(pending.id)).toBe("pending")

        const response = await read()
        expect(response.data.full_refunds).toEqual({
          period: { at: response.data.as_of },
          total: 2,
          pending: 1,
          failed: 1,
          exclusions: [],
        })
        const list = await api.get("/admin/refunds", { headers: admin })
        expect(list.data.count).toBe(2)
      })
    })

    describe("Order volume (#261)", () => {
      const HOUR = 60 * MINUTE
      /** Moves an Order's recorded placement to `at`, as history would hold it. */
      const placedAt = async (orderId: string, at: Date) => {
        const [record] = await operations().listOrderOperations({
          order_id: orderId,
        })
        await operations().updateOrderOperations({
          id: record.id,
          placed_at: at,
        })
      }
      const placeAt = async (at: Date, restaurantId = pizzeriaId) => {
        const order = await placePaidOrder(restaurantId)
        await placedAt(order.id, at)
        return order
      }
      const readAt = async (
        now: Date,
        scope:
          | { type: "platform" }
          | { type: "restaurant"; restaurant_id: string } = {
          type: "platform",
        },
        range: OperationsRange = "7_days",
      ) =>
        (
          await readAdminOperationsWorkflow(getContainer()).run({
            input: { scope, now: now.toISOString(), range },
          })
        ).result

      it("counts placements from exactly 24 hours before now, inclusive, to now, exclusive", async () => {
        const now = new Date(Date.parse("2026-11-28T13:00:00.000Z"))
        // At 14:00: yesterday 13:30 is outside, 14:30 inside.
        await placeAt(new Date(now.getTime() - 24 * HOUR - 30 * MINUTE))
        await placeAt(new Date(now.getTime() - 23 * HOUR - 30 * MINUTE))
        // BVA: the first second of the period is in, now itself is out.
        await placeAt(new Date(now.getTime() - 24 * HOUR))
        await placeAt(new Date(now.getTime() - 24 * HOUR - 1000))
        await placeAt(now)

        const { placements } = await readAt(now)
        expect(placements.total).toBe(2)
        expect(placements.period).toEqual({
          starts_at: "2026-11-27T13:00:00.000Z",
          ends_at: "2026-11-28T13:00:00.000Z",
        })
      })

      it("keeps cancelled Orders in the volume and counts them by cancellation category", async () => {
        await placePaidOrder(pizzeriaId)
        await accepted()
        const rejected = await placePaidOrder(pizzeriaId)
        expect((await reject(staff, rejected.id)).status).toBe(200)
        const withdrawn = await placePaidOrder(pizzeriaId)
        expect((await harness.cancel(customer, withdrawn.id)).status).toBe(200)

        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.placements.total).toBe(4)
        expect(response.data.placements.cancelled).toEqual({
          total: 2,
          categories: [
            { category: "restaurant_rejected", count: 1 },
            { category: "acceptance_timeout", count: 0 },
            { category: "customer_cancelled", count: 1 },
            { category: "unassigned_timeout", count: 0 },
            { category: "operator_cancelled", count: 0 },
          ],
        })
        expect(response.data.orders_per_hour.total).toBe(4)
        expect(response.data.orders_per_hour.hours.at(-1)).toMatchObject({
          is_current: true,
          count: 4,
        })
      })

      it("counts the repeated 02:00 hour of 25 October 2026 as two hours", async () => {
        // 02:30 at +02:00, then 02:30 again at +01:00.
        await placeAt(new Date("2026-10-25T00:30:00.000Z"))
        await placeAt(new Date("2026-10-25T01:30:00.000Z"))
        await placeAt(new Date("2026-10-25T01:45:00.000Z"))

        const { orders_per_hour } = await readAt(
          new Date("2026-10-25T09:20:00.000Z"),
        )
        expect(
          orders_per_hour.hours
            .filter(({ local_time }) => local_time === "02:00")
            .map(({ utc_offset, count }) => ({ utc_offset, count })),
        ).toEqual([
          { utc_offset: "+02:00", count: 1 },
          { utc_offset: "+01:00", count: 2 },
        ])
        expect(orders_per_hour.total).toBe(3)
      })

      it("counts placements per Copenhagen day over the previous seven complete days and averages them over seven", async () => {
        // 00:30 and 23:30 Copenhagen time on the 25-hour 25 October.
        await placeAt(new Date("2026-10-24T22:30:00.000Z"))
        await placeAt(new Date("2026-10-25T22:30:00.000Z"))
        // 23:30 on 18 October, before the seven days.
        await placeAt(new Date("2026-10-18T21:30:00.000Z"))
        await placeAt(new Date("2026-10-20T10:00:00.000Z"))
        // 00:30 on 26 October: today, not a complete day yet.
        await placeAt(new Date("2026-10-25T23:30:00.000Z"))

        const { placements_per_day } = await readAt(
          new Date("2026-10-26T10:00:00.000Z"),
        )
        expect(placements_per_day.range).toBe("7_days")
        expect(
          placements_per_day.periods.map(({ starts_on, count }) => [
            starts_on,
            count,
          ]),
        ).toEqual([
          ["2026-10-19", 0],
          ["2026-10-20", 1],
          ["2026-10-21", 0],
          ["2026-10-22", 0],
          ["2026-10-23", 0],
          ["2026-10-24", 0],
          ["2026-10-25", 2],
        ])
        expect(placements_per_day.total).toBe(3)
        expect(placements_per_day.average_per_period).toBe(0.4)
      })

      const countsOf = (periods: { starts_on: string; count: number }[]) =>
        Object.fromEntries(
          periods
            .filter(({ count }) => count > 0)
            .map(({ starts_on, count }) => [starts_on, count]),
        )

      it("counts 30 complete Copenhagen days (#267), the 25-hour 25 October as one day", async () => {
        // 00:30 and 23:30 Copenhagen time on the 25-hour 25 October.
        await placeAt(new Date("2026-10-24T22:30:00.000Z"))
        await placeAt(new Date("2026-10-25T22:30:00.000Z"))
        // BVA: 00:00 on 11 October is the first moment, 23:59 the day before is out.
        await placeAt(new Date("2026-10-10T22:00:00.000Z"))
        await placeAt(new Date("2026-10-10T21:59:00.000Z"))
        // Today, 10 November, is not complete.
        await placeAt(new Date("2026-11-10T08:00:00.000Z"))

        const { placements_per_day } = await readAt(
          new Date("2026-11-10T10:00:00.000Z"),
          { type: "platform" },
          "30_days",
        )
        expect(placements_per_day).toMatchObject({
          range: "30_days",
          unit: "day",
          total: 3,
          average_per_period: 0.1,
        })
        expect(placements_per_day.periods).toHaveLength(30)
        expect(countsOf(placements_per_day.periods)).toEqual({
          "2026-10-11": 1,
          "2026-10-25": 2,
        })
      })

      it("counts 12 complete ISO weeks from Monday 00:00 Copenhagen time (#267), week 53 of 2026 across the year end", async () => {
        // Sunday 27 December 23:59 is week 52; Monday 28 December 00:00 week 53.
        await placeAt(new Date("2026-12-27T22:59:00.000Z"))
        await placeAt(new Date("2026-12-27T23:00:00.000Z"))
        // 2 January 2027 is still week 53 of 2026.
        await placeAt(new Date("2027-01-02T12:00:00.000Z"))
        // The 25-hour 25 October is the Sunday of week 43.
        await placeAt(new Date("2026-10-25T10:00:00.000Z"))
        // Monday 4 January 2027 is the current week.
        await placeAt(new Date("2027-01-04T08:00:00.000Z"))

        const { placements_per_day } = await readAt(
          new Date("2027-01-06T10:00:00.000Z"),
          { type: "platform" },
          "12_weeks",
        )
        expect(placements_per_day).toMatchObject({
          range: "12_weeks",
          unit: "week",
          total: 4,
          average_per_period: 0.3,
        })
        expect(placements_per_day.periods).toHaveLength(12)
        expect(countsOf(placements_per_day.periods)).toEqual({
          "2026-10-19": 1,
          "2026-12-21": 1,
          "2026-12-28": 2,
        })
        expect(placements_per_day.periods.at(-1)).toMatchObject({
          starts_on: "2026-12-28",
          ends_on: "2027-01-03",
          iso_week: "2026-W53",
        })
      })

      it("counts 12 complete Copenhagen months (#267), February as one month", async () => {
        // BVA: 1 February 00:00 and 28 February 23:59 Copenhagen time.
        await placeAt(new Date("2026-01-31T23:00:00.000Z"))
        await placeAt(new Date("2026-02-28T22:59:00.000Z"))
        // 31 January 23:59 is January; 1 March 00:00 is March.
        await placeAt(new Date("2026-01-31T22:59:00.000Z"))
        await placeAt(new Date("2026-02-28T23:00:00.000Z"))
        // October 2025 is before the range; November 2026 is the current month.
        await placeAt(new Date("2025-10-31T22:59:00.000Z"))
        await placeAt(new Date("2026-11-02T08:00:00.000Z"))

        const { placements_per_day } = await readAt(
          new Date("2026-11-28T13:00:00.000Z"),
          { type: "platform" },
          "12_months",
        )
        expect(placements_per_day).toMatchObject({
          range: "12_months",
          unit: "month",
          period: {
            starts_at: "2025-10-31T23:00:00.000Z",
            ends_at: "2026-10-31T23:00:00.000Z",
          },
          total: 4,
          average_per_period: 0.3,
        })
        expect(countsOf(placements_per_day.periods)).toEqual({
          "2026-01-01": 1,
          "2026-02-01": 2,
          "2026-03-01": 1,
        })
      })

      it("takes the range from the address and refuses an unknown one (#267)", async () => {
        await placeAt(new Date(Date.now() - 40 * 24 * HOUR))
        const months = await api.get("/admin/operations?range=12_months", {
          headers: admin,
          validateStatus: () => true,
        })
        expect(months.status).toBe(200)
        expect(months.data.placements_per_day).toMatchObject({
          range: "12_months",
          unit: "month",
          total: 1,
        })
        expect(months.data.placements_per_day.periods).toHaveLength(12)
        expect(months.data.times_per_day.range).toBe("12_months")
        expect(months.data.times_per_day.periods).toHaveLength(12)
        // The last 24 hours still compare with the previous seven days.
        expect(months.data.processing_time).toHaveProperty(
          "previous_7_days_average_seconds",
        )

        const byDefault = await read()
        expect(byDefault.data.placements_per_day).toMatchObject({
          range: "7_days",
          total: 0,
        })
        expect(byDefault.data.placements_per_day.periods).toHaveLength(7)

        // One Restaurant's figures over the range: another's Order is out.
        const { burgerId } = harness.seeded()
        await placeAt(new Date(Date.now() - 40 * 24 * HOUR), burgerId)
        const own = await api.get(
          `/admin/operations?range=12_months&restaurant_id=${pizzeriaId}`,
          { headers: admin, validateStatus: () => true },
        )
        expect(own.status).toBe(200)
        expect(own.data.scope).toEqual({
          type: "restaurant",
          restaurant_id: pizzeriaId,
        })
        expect(own.data.placements_per_day).toMatchObject({
          range: "12_months",
          total: 1,
        })

        const unknown = await api.get("/admin/operations?range=2_years", {
          headers: admin,
          validateStatus: () => true,
        })
        expect(unknown.status).toBe(400)
      })

      it("narrows the volume to one Restaurant", async () => {
        const now = new Date()
        await placeAt(new Date(now.getTime() - HOUR))
        const { burgerId } = harness.seeded()
        await placeAt(new Date(now.getTime() - HOUR), burgerId)

        const own = await readAt(now, {
          type: "restaurant",
          restaurant_id: pizzeriaId,
        })
        expect(own.placements.total).toBe(1)
        expect(own.orders_per_hour.total).toBe(1)
        expect((await readAt(now)).placements.total).toBe(2)
        const other = await readAt(now, {
          type: "restaurant",
          restaurant_id: await restaurantWithoutOrders(),
        })
        expect(other.placements.total).toBe(0)
      })

      describe("Busy hours (#269)", () => {
        const averageOf = (
          figure: { days: { hours: { average: number }[] }[] },
          weekday: number,
          hour: number,
        ) => figure.days[weekday - 1].hours[hour].average

        it("averages each Copenhagen weekday and hour over the four complete ISO weeks before the current one", async () => {
          // Thursday 26 November 2026: weeks 44 to 47 count.
          const now = new Date("2026-11-26T12:00:00.000Z")
          // Two Orders on each of four Fridays at 18:15 Copenhagen time.
          for (const friday of ["10-30", "11-06", "11-13", "11-20"])
            for (let order = 0; order < 2; order++)
              await placeAt(new Date(`2026-${friday}T17:15:00.000Z`))
          // Sunday 22 November 23:59 counts in week 47...
          await placeAt(new Date("2026-11-22T22:59:00.000Z"))
          // ...and Monday 00:00 starts the current week, which never counts.
          await placeAt(new Date("2026-11-22T23:00:00.000Z"))
          // Before week 44.
          await placeAt(new Date("2026-10-25T22:59:00.000Z"))

          const { busy_hours } = await readAt(now)
          expect(busy_hours.weeks.map(({ iso_week }) => iso_week)).toEqual([
            "2026-W44",
            "2026-W45",
            "2026-W46",
            "2026-W47",
          ])
          expect(averageOf(busy_hours, 5, 18)).toBe(2)
          expect(averageOf(busy_hours, 5, 19)).toBe(0)
          expect(averageOf(busy_hours, 7, 23)).toBe(0.3)
          expect(averageOf(busy_hours, 1, 0)).toBe(0)
          expect(busy_hours.total).toBe(9)
          expect(busy_hours.busiest).toEqual({
            weekday: 5,
            local_time: "18:00",
            average: 2,
          })
        })

        it("counts both 02:00 hours of 25 October 2026 into Sunday 02:00 and divides by 4", async () => {
          // 02:30 +02:00 and 02:30 +01:00.
          await placeAt(new Date("2026-10-25T00:30:00.000Z"))
          await placeAt(new Date("2026-10-25T01:30:00.000Z"))
          const { busy_hours } = await readAt(
            new Date("2026-11-02T12:00:00.000Z"),
          )
          expect(averageOf(busy_hours, 7, 2)).toBe(0.5)
          expect(averageOf(busy_hours, 7, 1)).toBe(0)
          expect(averageOf(busy_hours, 7, 3)).toBe(0)
        })

        it("has no Sunday 02:00 on 29 March 2026, so it reads 0 there", async () => {
          // 01:30 +01:00, then 03:30 +02:00 an hour later.
          await placeAt(new Date("2026-03-29T00:30:00.000Z"))
          await placeAt(new Date("2026-03-29T01:30:00.000Z"))
          const { busy_hours } = await readAt(
            new Date("2026-04-06T12:00:00.000Z"),
          )
          expect(averageOf(busy_hours, 7, 1)).toBe(0.3)
          expect(averageOf(busy_hours, 7, 2)).toBe(0)
          expect(averageOf(busy_hours, 7, 3)).toBe(0.3)
        })

        it("narrows to one Restaurant and says there were no Orders without any", async () => {
          const now = new Date("2026-11-26T12:00:00.000Z")
          await placeAt(new Date("2026-11-20T17:15:00.000Z"))
          const { burgerId } = harness.seeded()
          await placeAt(new Date("2026-11-20T17:15:00.000Z"), burgerId)

          const own = await readAt(now, {
            type: "restaurant",
            restaurant_id: pizzeriaId,
          })
          expect(own.busy_hours.total).toBe(1)
          expect((await readAt(now)).busy_hours.total).toBe(2)
          const quiet = await readAt(now, {
            type: "restaurant",
            restaurant_id: await restaurantWithoutOrders(),
          })
          expect(quiet.busy_hours).toMatchObject({ total: 0, busiest: null })
        })
      })

      it("reads placements through the placement-time index", async () => {
        const knex = getContainer().resolve(
          ContainerRegistrationKeys.PG_CONNECTION,
        )
        const seen: { sql: string; bindings: unknown[] }[] = []
        const capture = (query: { sql: string; bindings: unknown[] }) => {
          // Not the delivered Orders without a handover time (#262), which
          // the processing time also selects by placement.
          if (
            /placed_at"?\s*>=/.test(query.sql) &&
            !/delivery_ended_at/.test(query.sql)
          )
            seen.push(query)
        }
        knex.on("query", capture)
        try {
          await readAt(new Date())
          await readAt(new Date(), { type: "platform" }, "12_months")
        } finally {
          knex.removeListener("query", capture)
        }
        // Placements with the Unfulfilled Orders (#263) and Orders per hour
        // (one query since #330), placements per day and Busy hours (#269),
        // at seven days and at 12 months (#267).
        expect(seen).toHaveLength(6)
        for (const { sql, bindings } of seen) {
          // The test database is tiny, so a sequential scan would be
          // cheaper; ruling it out shows whether the index can serve.
          const plan = (await knex.transaction(async (trx) => {
            await trx.raw("set local enable_seqscan = off")
            // The captured text is in the driver's `$1` form.
            const text = sql.replace(/\$\d+/g, "?")
            return trx.raw(`explain ${text}`, bindings as never)
          })) as unknown as { rows: Record<string, string>[] }
          const text = plan.rows.map((row) => row["QUERY PLAN"]).join("\n")
          expect(text).toMatch(/IDX_order_operation_placed_at/)
        }
      })
    })

    describe("Order processing time and Delivery transit time (#262)", () => {
      /**
       * Moves an Order's recorded times as history would hold them: the
       * placement and the copied pickup and handover on its operation record,
       * and the pickup and handover on its delivery. `null` removes a time.
       * A requested delivery time makes it a Scheduled Order (#304).
       */
      const retime = async (
        orderId: string,
        times: {
          placed_at?: Date | null
          requested_delivery_at?: Date | null
          picked_up_at?: Date | null
          handed_over_at?: Date | null
        },
      ) => {
        const [record] = await operations().listOrderOperations({
          order_id: orderId,
        })
        await operations().updateOrderOperations({
          id: record.id,
          ...("placed_at" in times && { placed_at: times.placed_at }),
          ...("requested_delivery_at" in times && {
            requested_delivery_at: times.requested_delivery_at,
          }),
          ...("picked_up_at" in times && {
            delivery_picked_up_at: times.picked_up_at,
          }),
          ...("handed_over_at" in times && {
            delivery_ended_at: times.handed_over_at,
          }),
        })
        const [intended] = await delivery().listIntendedDeliveries({
          order_id: orderId,
        })
        await delivery().updateIntendedDeliveries({
          id: intended.id,
          ...("picked_up_at" in times && { picked_up_at: times.picked_up_at }),
          ...("handed_over_at" in times && {
            terminal_at: times.handed_over_at,
          }),
        })
      }
      const readAt = async (
        now: Date,
        scope:
          | { type: "platform" }
          | { type: "restaurant"; restaurant_id: string } = {
          type: "platform",
        },
        range: OperationsRange = "7_days",
      ) =>
        (
          await readAdminOperationsWorkflow(getContainer()).run({
            input: { scope, now: now.toISOString(), range },
          })
        ).result

      it("averages 40 minutes over 3 Orders, excludes the legacy Order and leaves the cancelled and not-delivered Orders out", async () => {
        const handedOver = new Date(Date.now() - 60 * MINUTE)
        for (const minutes of [30, 40, 50]) {
          const order = await delivered()
          await retime(order.id, {
            placed_at: new Date(handedOver.getTime() - minutes * MINUTE),
            handed_over_at: handedOver,
          })
        }
        const legacy = await delivered()
        await retime(legacy.id, { placed_at: null })
        const rejected = await placePaidOrder(pizzeriaId)
        expect((await reject(staff, rejected.id)).status).toBe(200)
        // Cancelled after pickup: the delivery ends without handover.
        const { order: notDelivered } = await pickedUp()
        expect(
          (
            await api.post(
              `/admin/orders/${notDelivered.id}/operator-cancel`,
              { reason: "Restaurant lost power" },
              { headers: admin, validateStatus: () => true },
            )
          ).status,
        ).toBe(200)
        const [ended] = await operations().listOrderOperations({
          order_id: notDelivered.id,
        })
        expect(ended.delivery_outcome).toBe("not_delivered")

        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.processing_time).toMatchObject({
          period: response.data.placements.period,
          included: 3,
          average_seconds: 40 * 60,
          exclusions: [
            { reason: "no_placement_time", count: 1 },
            { reason: "no_handover_time", count: 0 },
            { reason: "scheduled_order", count: 0 },
          ],
        })
      })

      it("excludes a delivered Order without a handover time instead of averaging it as zero", async () => {
        const order = await delivered()
        await retime(order.id, { handed_over_at: null })

        const response = await read()
        expect(response.status).toBe(200)
        const { processing_time } = response.data
        expect(processing_time.included).toBe(0)
        expect(processing_time.average_seconds).toBeNull()
        expect(processing_time.exclusions).toEqual([
          { reason: "no_placement_time", count: 0 },
          { reason: "no_handover_time", count: 1 },
          { reason: "scheduled_order", count: 0 },
        ])
      })

      it("counts handovers from exactly 24 hours before now, inclusive, to now, exclusive", async () => {
        const now = new Date("2026-11-28T13:00:00.000Z")
        const handedOverAt = async (at: Date) => {
          const order = await delivered()
          await retime(order.id, {
            placed_at: new Date(at.getTime() - 30 * MINUTE),
            picked_up_at: new Date(at.getTime() - 10 * MINUTE),
            handed_over_at: at,
          })
        }
        // BVA: the first second of the period is in, now itself is out.
        await handedOverAt(new Date(now.getTime() - 24 * 60 * MINUTE))
        await handedOverAt(new Date(now.getTime() - 24 * 60 * MINUTE - 1000))
        await handedOverAt(now)

        const figures = await readAt(now)
        expect(figures.processing_time.included).toBe(1)
        expect(figures.delivery_transit_time.included).toBe(1)
        expect(figures.delivery_transit_time.period).toEqual({
          starts_at: "2026-11-27T13:00:00.000Z",
          ends_at: "2026-11-28T13:00:00.000Z",
        })
      })

      it("measures picked up 18:05, handed over 18:25 as 20 minutes in transit and excludes a delivery without a pickup time", async () => {
        // 18:05 and 18:25 on a clock 20 minutes apart, an hour before now.
        const handedOver = Date.now() - 60 * MINUTE
        const order = await delivered()
        await retime(order.id, {
          placed_at: new Date(handedOver - 45 * MINUTE),
          picked_up_at: new Date(handedOver - 20 * MINUTE),
          handed_over_at: new Date(handedOver),
        })
        const withoutPickup = await delivered()
        await retime(withoutPickup.id, {
          placed_at: new Date(handedOver - 40 * MINUTE),
          picked_up_at: null,
          handed_over_at: new Date(handedOver),
        })

        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.delivery_transit_time).toMatchObject({
          period: response.data.placements.period,
          included: 1,
          average_seconds: 20 * 60,
          exclusions: [{ reason: "no_pickup_time", count: 1 }],
        })
        // Both were placed, so both count for processing time.
        expect(response.data.processing_time.included).toBe(2)

        const now = new Date()
        const other = await readAt(now, {
          type: "restaurant",
          restaurant_id: await restaurantWithoutOrders(),
        })
        expect(other.processing_time.included).toBe(0)
        expect(other.delivery_transit_time.included).toBe(0)
        expect(other.delivery_transit_time.exclusions).toEqual([
          { reason: "no_pickup_time", count: 0 },
        ])
        const own = await readAt(now, {
          type: "restaurant",
          restaurant_id: pizzeriaId,
        })
        expect(own.delivery_transit_time.included).toBe(1)
      })

      it("averages the previous seven Copenhagen days, one average per day, and compares the last 24 hours with them", async () => {
        // 10:00 on Monday 26 October 2026, Copenhagen time.
        const now = new Date("2026-10-26T09:00:00.000Z")
        const handedOverAt = async (
          at: string,
          processingMinutes: number,
          transitMinutes: number,
        ) => {
          const order = await delivered()
          const handover = Date.parse(at)
          await retime(order.id, {
            placed_at: new Date(handover - processingMinutes * MINUTE),
            picked_up_at: new Date(handover - transitMinutes * MINUTE),
            handed_over_at: new Date(handover),
          })
        }
        await handedOverAt("2026-10-20T12:00:00.000Z", 45, 10)
        await handedOverAt("2026-10-20T18:00:00.000Z", 55, 20)
        // 23:30 on the 25-hour 25 October: in the seven days and the 24 hours.
        await handedOverAt("2026-10-25T22:30:00.000Z", 30, 10)
        // Today: in the 24 hours only.
        await handedOverAt("2026-10-26T08:00:00.000Z", 40, 14)

        const figures = await readAt(now)
        expect(figures.times_per_day.period).toEqual({
          starts_at: "2026-10-18T22:00:00.000Z",
          ends_at: "2026-10-25T23:00:00.000Z",
        })
        // (45 + 55 + 30) / 3 and (10 + 20 + 10) / 3 minutes.
        expect(figures.times_per_day.processing_time).toMatchObject({
          included: 3,
          average_seconds: 2600,
        })
        expect(figures.times_per_day.delivery_transit_time).toMatchObject({
          included: 3,
          average_seconds: 800,
        })
        expect(
          figures.times_per_day.periods.map(
            ({ starts_on, processing_time, delivery_transit_time }) => [
              starts_on,
              processing_time.average_seconds,
              delivery_transit_time.average_seconds,
            ],
          ),
        ).toEqual([
          ["2026-10-19", null, null],
          ["2026-10-20", 3000, 900],
          ["2026-10-21", null, null],
          ["2026-10-22", null, null],
          ["2026-10-23", null, null],
          ["2026-10-24", null, null],
          ["2026-10-25", 1800, 600],
        ])
        // 35 minutes against 43.3 is 19% faster; 12 against 13.3 is 10%.
        expect(figures.processing_time).toMatchObject({
          included: 2,
          average_seconds: 2100,
          change_from_previous_7_days_percent: -19,
          previous_7_days_average_seconds: 2600,
        })
        expect(figures.delivery_transit_time).toMatchObject({
          included: 2,
          average_seconds: 720,
          change_from_previous_7_days_percent: -10,
        })
      })

      it("gives one average per Copenhagen month over 12 months by handover (#267), a gap for a month without handovers, and keeps comparing the last 24 hours with seven days", async () => {
        const now = new Date("2026-11-28T13:00:00.000Z")
        const handedOverAt = async (at: string, processingMinutes: number) => {
          const order = await delivered()
          const handover = Date.parse(at)
          await retime(order.id, {
            placed_at: new Date(handover - processingMinutes * MINUTE),
            picked_up_at: new Date(handover - 10 * MINUTE),
            handed_over_at: new Date(handover),
          })
        }
        // 1 February 00:20 Copenhagen time, placed in January: February by handover.
        await handedOverAt("2026-01-31T23:20:00.000Z", 40)
        await handedOverAt("2026-02-15T12:00:00.000Z", 60)
        // Last week: in the seven days, but in the current month.
        await handedOverAt("2026-11-24T12:00:00.000Z", 30)
        // Earlier today: the last 24 hours only.
        await handedOverAt("2026-11-28T11:00:00.000Z", 45)

        const figures = await readAt(now, { type: "platform" }, "12_months")
        expect(figures.times_per_day).toMatchObject({
          range: "12_months",
          unit: "month",
          processing_time: { included: 2, average_seconds: 3000 },
        })
        expect(
          figures.times_per_day.periods.map(
            ({ starts_on, processing_time, delivery_transit_time }) => [
              starts_on,
              processing_time.average_seconds,
              delivery_transit_time.average_seconds,
            ],
          ),
        ).toEqual([
          ["2025-11-01", null, null],
          ["2025-12-01", null, null],
          ["2026-01-01", null, null],
          ["2026-02-01", 3000, 600],
          ["2026-03-01", null, null],
          ["2026-04-01", null, null],
          ["2026-05-01", null, null],
          ["2026-06-01", null, null],
          ["2026-07-01", null, null],
          ["2026-08-01", null, null],
          ["2026-09-01", null, null],
          ["2026-10-01", null, null],
        ])
        // 45 minutes against the seven days' 30 is 50% slower.
        expect(figures.processing_time).toMatchObject({
          average_seconds: 2700,
          previous_7_days_average_seconds: 1800,
          change_from_previous_7_days_percent: 50,
        })
      })

      describe("Scheduled Orders (#304)", () => {
        /**
         * A delivered Order placed `processingMinutes` and picked up
         * `transitMinutes` before its handover, scheduled for the handover
         * time when `scheduled`.
         */
        const handedOverAt = async (
          at: number,
          processingMinutes: number,
          transitMinutes: number,
          scheduled = false,
        ) => {
          const order = await delivered()
          await retime(order.id, {
            placed_at: new Date(at - processingMinutes * MINUTE),
            requested_delivery_at: scheduled ? new Date(at) : null,
            picked_up_at: new Date(at - transitMinutes * MINUTE),
            handed_over_at: new Date(at),
          })
        }

        it("leaves a handed-over Scheduled Order out of processing time as scheduled_order in the 24 hours, its comparison and each day, and keeps it in transit time", async () => {
          // 10:00 on Monday 26 October 2026, Copenhagen time.
          const now = new Date("2026-10-26T09:00:00.000Z")
          await handedOverAt(Date.parse("2026-10-20T12:00:00.000Z"), 40, 10)
          // Placed 15:00 for 18:30 the same day: three and a half hours.
          await handedOverAt(
            Date.parse("2026-10-20T16:30:00.000Z"),
            210,
            20,
            true,
          )
          // Today: in the 24 hours only.
          await handedOverAt(Date.parse("2026-10-26T07:00:00.000Z"), 30, 12)
          await handedOverAt(
            Date.parse("2026-10-26T08:00:00.000Z"),
            200,
            14,
            true,
          )

          const figures = await readAt(now)
          expect(figures.times_per_day.processing_time).toEqual(
            expect.objectContaining({
              included: 1,
              average_seconds: 40 * 60,
              exclusions: [
                { reason: "no_placement_time", count: 0 },
                { reason: "no_handover_time", count: 0 },
                { reason: "scheduled_order", count: 1 },
              ],
            }),
          )
          // (10 + 20) / 2 minutes: transit time measures it as any other.
          expect(figures.times_per_day.delivery_transit_time).toMatchObject({
            included: 2,
            average_seconds: 15 * 60,
          })
          const day = figures.times_per_day.periods.find(
            ({ starts_on }) => starts_on === "2026-10-20",
          )
          expect(day).toMatchObject({
            processing_time: { included: 1, average_seconds: 40 * 60 },
            delivery_transit_time: { included: 2, average_seconds: 15 * 60 },
          })
          // 30 minutes against the seven days' 40 is 25% faster.
          expect(figures.processing_time).toMatchObject({
            included: 1,
            average_seconds: 30 * 60,
            previous_7_days_average_seconds: 40 * 60,
            change_from_previous_7_days_percent: -25,
            exclusions: [
              { reason: "no_placement_time", count: 0 },
              { reason: "no_handover_time", count: 0 },
              { reason: "scheduled_order", count: 1 },
            ],
          })
          // (12 + 14) / 2 minutes.
          expect(figures.delivery_transit_time).toMatchObject({
            included: 2,
            average_seconds: 13 * 60,
          })
        })

        it("has a day of only Scheduled Orders without a processing time average, never zero", async () => {
          const now = new Date("2026-10-26T09:00:00.000Z")
          await handedOverAt(
            Date.parse("2026-10-21T12:00:00.000Z"),
            180,
            10,
            true,
          )

          const figures = await readAt(now)
          const day = figures.times_per_day.periods.find(
            ({ starts_on }) => starts_on === "2026-10-21",
          )
          expect(day?.processing_time).toEqual({
            included: 0,
            average_seconds: null,
          })
          expect(day?.delivery_transit_time).toEqual({
            included: 1,
            average_seconds: 10 * 60,
          })
        })

        it("counts an Order without a placement time once, under no_placement_time, even with a requested time", async () => {
          const handover = Date.now() - 60 * MINUTE
          const order = await delivered()
          await retime(order.id, {
            placed_at: null,
            requested_delivery_at: new Date(handover),
            handed_over_at: new Date(handover),
          })

          const response = await read()
          expect(response.data.processing_time.exclusions).toEqual([
            { reason: "no_placement_time", count: 1 },
            { reason: "no_handover_time", count: 0 },
            { reason: "scheduled_order", count: 0 },
          ])
        })

        it("shows Restaurant staff the same scheduled_order exclusion operators see", async () => {
          const handover = Date.now() - 60 * MINUTE
          await handedOverAt(handover, 35, 10)
          await handedOverAt(handover, 240, 10, true)

          const operator = await api.get(
            `/admin/operations?restaurant_id=${pizzeriaId}`,
            { headers: admin, validateStatus: () => true },
          )
          const own = await api.get(
            `/partner/restaurants/${pizzeriaId}/operations`,
            { headers: staff, validateStatus: () => true },
          )
          expect(operator.status).toBe(200)
          expect(own.status).toBe(200)
          const expected = {
            included: 1,
            average_seconds: 35 * 60,
            exclusions: [
              { reason: "no_placement_time", count: 0 },
              { reason: "no_handover_time", count: 0 },
              { reason: "scheduled_order", count: 1 },
            ],
          }
          expect(operator.data.processing_time).toMatchObject(expected)
          expect(own.data.processing_time).toMatchObject(expected)
          expect(own.data.times_per_day.processing_time).toEqual(
            operator.data.times_per_day.processing_time,
          )
          // Staff see processing time only, so compare that per period.
          const processingByPeriod = (
            periods: { starts_on: string; processing_time: unknown }[],
          ) =>
            periods.map(({ starts_on, processing_time }) => ({
              starts_on,
              processing_time,
            }))
          expect(processingByPeriod(own.data.times_per_day.periods)).toEqual(
            processingByPeriod(operator.data.times_per_day.periods),
          )
        })

        it.each([
          { range: "12_weeks" as const, starts_on: "2026-09-14" },
          { range: "12_months" as const, starts_on: "2026-09-01" },
        ])(
          "leaves a Scheduled Order out of processing time in the $range series and keeps it in transit time",
          async ({ range, starts_on }) => {
            // 10:00 on Monday 26 October 2026, Copenhagen time.
            const now = new Date("2026-10-26T09:00:00.000Z")
            // Tuesday 15 September: in ISO week 38 and in September.
            const at = Date.parse("2026-09-15T10:00:00.000Z")
            await handedOverAt(at, 40, 10)
            await handedOverAt(at, 210, 20, true)

            const figures = await readAt(now, { type: "platform" }, range)
            expect(figures.times_per_day.processing_time).toMatchObject({
              included: 1,
              average_seconds: 40 * 60,
            })
            const period = figures.times_per_day.periods.find(
              (candidate) => candidate.starts_on === starts_on,
            )
            expect(period).toMatchObject({
              processing_time: { included: 1, average_seconds: 40 * 60 },
              delivery_transit_time: { included: 2, average_seconds: 15 * 60 },
            })
          },
        )
      })

      it("reads handovers through the delivery-end-time indexes", async () => {
        const knex = getContainer().resolve(
          ContainerRegistrationKeys.PG_CONNECTION,
        )
        const seen: { sql: string; bindings: unknown[] }[] = []
        const capture = (query: { sql: string; bindings: unknown[] }) => {
          if (/(delivery_ended_at|terminal_at)"?\s*>=/.test(query.sql))
            seen.push(query)
        }
        knex.on("query", capture)
        try {
          await readAt(new Date())
          await readAt(new Date(), { type: "platform" }, "12_months")
        } finally {
          knex.removeListener("query", capture)
        }
        // On the Order and on the delivery: every total in one query (#330)
        // and the averages per day or, at 12 months (#267), per month.
        expect(seen).toHaveLength(8)
        const plans: string[] = []
        for (const { sql, bindings } of seen) {
          // The test database is tiny, so a sequential scan would be
          // cheaper; ruling it out shows whether the index can serve.
          const plan = (await knex.transaction(async (trx) => {
            await trx.raw("set local enable_seqscan = off")
            const text = sql.replace(/\$\d+/g, "?")
            return trx.raw(`explain ${text}`, bindings as never)
          })) as unknown as { rows: Record<string, string>[] }
          plans.push(plan.rows.map((row) => row["QUERY PLAN"]).join("\n"))
        }
        for (const plan of plans)
          expect(plan).toMatch(
            /IDX_order_operation_(restaurant_id_)?delivery_ended_at|IDX_intended_delivery_(delivered_terminal_at_id|restaurant_id_terminal_at_id)/,
          )
        expect(plans.join("\n")).toMatch(
          // Either handover-time index: on this tiny table both cost the same.
          /IDX_order_operation_(restaurant_id_)?delivery_ended_at/,
        )
        expect(plans.join("\n")).toMatch(
          // Either delivered handover-time index serves it.
          /IDX_intended_delivery_(delivered_terminal_at_id|restaurant_id_terminal_at_id)/,
        )
      })
    })

    describe("Unfulfilled Orders and the Customer rating (#263)", () => {
      const DAY = 24 * 60 * MINUTE
      const recordOf = async (orderId: string) =>
        (await operations().listOrderOperations({ order_id: orderId }))[0]
      const operatorCancel = (orderId: string) =>
        api.post(
          `/admin/orders/${orderId}/operator-cancel`,
          { reason: "Restaurant lost power" },
          { headers: admin, validateStatus: () => true },
        )

      it("rates 4 of 6 ended Orders unfulfilled by cause and shows the still-open Order apart", async () => {
        await delivered()
        await delivered()
        const withdrawn = await placePaidOrder(pizzeriaId)
        expect((await harness.cancel(customer, withdrawn.id)).status).toBe(200)
        const rejected = await placePaidOrder(pizzeriaId)
        expect((await reject(staff, rejected.id)).status).toBe(200)
        // Cancelled after pickup: the cancellation is the cause, not the
        // delivery that then ended without handover.
        const { order: cancelledOnTheWay } = await pickedUp()
        expect((await operatorCancel(cancelledOnTheWay.id)).status).toBe(200)
        expect((await recordOf(cancelledOnTheWay.id)).delivery_outcome).toBe(
          "not_delivered",
        )
        // A delivery that ended without handover and without cancellation,
        // as history would hold a failed delivery.
        const { order: failed } = await pickedUp()
        await operations().updateOrderOperations({
          id: (await recordOf(failed.id)).id,
          delivery_outcome: "not_delivered",
          delivery_ended_at: new Date(),
        })
        await accepted()
        // Placed before the last 24 hours: in neither number.
        const older = await placePaidOrder(pizzeriaId)
        await operations().updateOrderOperations({
          id: (await recordOf(older.id)).id,
          placed_at: new Date(Date.now() - DAY - 5 * MINUTE),
        })

        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.unfulfilled_orders).toEqual({
          period: response.data.placements.period,
          placed: 7,
          ended: 6,
          unfulfilled: 4,
          rate_percent: 66.7,
          causes: [
            { cause: "customer_cancelled", group: "customer", count: 1 },
            { cause: "restaurant_rejected", group: "restaurant", count: 1 },
            { cause: "acceptance_timeout", group: "restaurant", count: 0 },
            { cause: "unassigned_timeout", group: "mtogo", count: 0 },
            { cause: "operator_cancelled", group: "mtogo", count: 1 },
            { cause: "delivery_failed", group: "mtogo", count: 1 },
          ],
          groups: [
            { group: "customer", count: 1 },
            { group: "restaurant", count: 1 },
            { group: "mtogo", count: 2 },
          ],
          exclusions: [{ reason: "still_open", count: 1 }],
        })
        // The same placements the volume counts.
        expect(response.data.placements.total).toBe(7)
      })

      it("has no rate while every placement is still open, never 0%", async () => {
        await placePaidOrder(pizzeriaId)
        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.unfulfilled_orders).toMatchObject({
          placed: 1,
          ended: 0,
          rate_percent: null,
          exclusions: [{ reason: "still_open", count: 1 }],
        })
      })

      it("shows the Feedback page's experience rating for the last 30 days, and none for one Restaurant", async () => {
        const feedback = () =>
          getContainer().resolve<FeedbackModuleService>(FEEDBACK_MODULE)
        const now = Date.now()
        const rated = [
          { at: now - DAY, rating: 5 },
          { at: now - 29 * DAY, rating: 2 },
          // Outside the last 30 days.
          { at: now - 31 * DAY, rating: 1 },
        ]
        for (const [index, { at, rating }] of rated.entries())
          await feedback().createFeedbacks({
            order_id: `operations-rated-${index}`,
            customer_id: "customer",
            restaurant_id: pizzeriaId,
            agent_id: "agent",
            delivered_at: new Date(at),
            food_rating: 4,
            experience_rating: rating,
            agent_rating: 4,
          })

        const response = await read()
        expect(response.status).toBe(200)
        const rating = response.data.customer_rating
        expect(rating).toMatchObject({ average: 3.5, count: 2 })
        expect(rating.period.key).toBe("last_30_days")
        expect(
          Date.parse(rating.period.ends_at) -
            Date.parse(rating.period.starts_at),
        ).toBe(30 * DAY)
        const page = await api.get("/admin/feedback/statistics", {
          headers: admin,
        })
        expect(page.data.experience).toMatchObject({
          average: rating.average,
          count: rating.count,
        })

        const scoped = await readAdminOperationsWorkflow(getContainer()).run({
          input: {
            scope: { type: "restaurant", restaurant_id: pizzeriaId },
            now: new Date().toISOString(),
          },
        })
        expect(scoped.result.customer_rating).toBeNull()
      })

      it("has no average while nobody has rated in the last 30 days, never zero", async () => {
        const response = await read()
        expect(response.status).toBe(200)
        expect(response.data.customer_rating).toMatchObject({
          average: null,
          count: 0,
        })
      })
    })

    describe("one Restaurant's operations for its staff and operators (#264)", () => {
      /** Every measure the staff view carries, and nothing else. */
      const STAFF_MEASURES = [
        "as_of",
        "scope",
        "open_orders",
        "placements",
        "orders_per_hour",
        "placements_per_day",
        "busy_hours",
        "processing_time",
        "times_per_day",
        "unfulfilled_orders",
      ]
      const staffRead = (
        headers: Record<string, string>,
        restaurantId = pizzeriaId,
      ) =>
        api.get(`/partner/restaurants/${restaurantId}/operations`, {
          headers,
          validateStatus: () => true,
        })
      const adminRead = (query: string) =>
        api.get(`/admin/operations${query}`, {
          headers: admin,
          validateStatus: () => true,
        })
      /** The figures, without the moments they were calculated for. */
      const figuresOf = (body: Record<string, unknown>) =>
        JSON.parse(
          JSON.stringify(body).replace(
            /"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z"/g,
            '"moment"',
          ),
        )

      it("shows staff their own Restaurant's figures and never Full refunds, attention or Delivery transit time", async () => {
        await delivered()
        await placePaidOrder(pizzeriaId)
        const rejected = await placePaidOrder(pizzeriaId)
        expect((await reject(staff, rejected.id)).status).toBe(200)
        const { burgerId } = harness.seeded()
        await placePaidOrder(burgerId)

        const response = await staffRead(staff)
        expect(response.status).toBe(200)
        expect(Object.keys(response.data).sort()).toEqual(
          [...STAFF_MEASURES].sort(),
        )
        expect(response.data.scope).toEqual({
          type: "restaurant",
          restaurant_id: pizzeriaId,
        })
        expect(response.data.open_orders.total).toBe(1)
        expect(response.data.placements).toMatchObject({
          total: 3,
          cancelled: { total: 1 },
        })
        expect(response.data.processing_time.included).toBe(1)
        expect(response.data.unfulfilled_orders).toMatchObject({
          placed: 3,
          ended: 2,
          unfulfilled: 1,
        })
        expect(Object.keys(response.data.times_per_day).sort()).toEqual([
          "period",
          "periods",
          "processing_time",
          "range",
          "unit",
        ])
        for (const each of response.data.times_per_day.periods)
          expect(Object.keys(each).sort()).toEqual([
            "ends_on",
            "iso_week",
            "processing_time",
            "starts_on",
          ])
        expect(JSON.stringify(response.data)).not.toMatch(
          /full_refunds|attention|unassigned_deliveries|transit|customer_rating/,
        )
      })

      it("gives operators choosing the Restaurant the same figures its staff see, and all Restaurants by default", async () => {
        await delivered()
        await placePaidOrder(pizzeriaId)
        const { burgerId } = harness.seeded()
        await placePaidOrder(burgerId)

        const all = await adminRead("")
        expect(all.status).toBe(200)
        expect(all.data.scope).toEqual({ type: "platform" })
        expect(all.data.placements.total).toBe(3)

        const own = await adminRead(`?restaurant_id=${pizzeriaId}`)
        expect(own.status).toBe(200)
        expect(own.data.scope).toEqual({
          type: "restaurant",
          restaurant_id: pizzeriaId,
        })
        expect(own.data.customer_rating).toBeNull()
        const seen = (await staffRead(staff)).data
        const operatorView = Object.fromEntries(
          STAFF_MEASURES.map((key) => [key, own.data[key]]),
        )
        const { delivery_transit_time: _t, ...processingTotals } =
          operatorView.times_per_day
        operatorView.times_per_day = {
          ...processingTotals,
          periods: processingTotals.periods.map(
            ({ delivery_transit_time: _p, ...each }: Record<string, unknown>) =>
              each,
          ),
        }
        expect(figuresOf(operatorView)).toEqual(figuresOf(seen))
        // The operator's Restaurant view keeps the operator-only figures.
        expect(own.data).toHaveProperty("full_refunds")
        expect(own.data).toHaveProperty("delivery_transit_time")
      })

      describe("over a chosen range (#268)", () => {
        const DAY = 24 * 60 * MINUTE
        /** A paid Order whose recorded placement lies `days` before now. */
        const placedDaysAgo = async (days: number, restaurantId: string) => {
          const order = await placePaidOrder(restaurantId)
          const [record] = await operations().listOrderOperations({
            order_id: order.id,
          })
          await operations().updateOrderOperations({
            id: record.id,
            placed_at: new Date(Date.now() - days * DAY),
          })
          return order
        }
        const rangedRead = (
          headers: Record<string, string>,
          range: string,
          restaurantId = pizzeriaId,
        ) =>
          api.get(
            `/partner/restaurants/${restaurantId}/operations?range=${range}`,
            { headers, validateStatus: () => true },
          )

        it.each([
          {
            range: "30_days",
            unit: "day",
            periods: 30,
            reason: "complete Copenhagen days",
          },
          {
            range: "12_weeks",
            unit: "week",
            periods: 12,
            reason: "ISO weeks from Monday",
          },
          {
            range: "12_months",
            unit: "month",
            periods: 12,
            reason: "calendar months",
          },
        ] as const)(
          "counts only the own Restaurant over $range ($reason), as the operator sees it",
          async ({ range, unit, periods }) => {
            // Inside every range: older than the current week, month and day.
            await placedDaysAgo(3, pizzeriaId)
            await placedDaysAgo(3, harness.seeded().burgerId)
            // Before every range.
            await placedDaysAgo(500, pizzeriaId)

            const seen = await rangedRead(staff, range)
            expect(seen.status).toBe(200)
            expect(Object.keys(seen.data).sort()).toEqual(
              [...STAFF_MEASURES].sort(),
            )
            expect(seen.data.placements_per_day).toMatchObject({
              range,
              unit,
            })
            expect(seen.data.placements_per_day.periods).toHaveLength(periods)
            expect(seen.data.times_per_day).toMatchObject({ range, unit })
            expect(seen.data.times_per_day.periods).toHaveLength(periods)
            expect(JSON.stringify(seen.data)).not.toMatch(
              /full_refunds|attention|unassigned_deliveries|transit|customer_rating/,
            )

            const own = await adminRead(
              `?restaurant_id=${pizzeriaId}&range=${range}`,
            )
            expect(figuresOf(seen.data.placements_per_day)).toEqual(
              figuresOf(own.data.placements_per_day),
            )
            expect(seen.data.times_per_day.processing_time).toEqual(
              own.data.times_per_day.processing_time,
            )
          },
        )

        it("puts one own Order in the 12-month total and keeps the 24-hour comparison on seven days", async () => {
          await placedDaysAgo(40, pizzeriaId)
          await placedDaysAgo(40, harness.seeded().burgerId)
          const seen = await rangedRead(staff, "12_months")
          expect(seen.data.placements_per_day.total).toBe(1)
          expect(seen.data.processing_time).toHaveProperty(
            "previous_7_days_average_seconds",
          )
          const byDefault = await staffRead(staff)
          expect(byDefault.data.placements_per_day).toMatchObject({
            range: "7_days",
            unit: "day",
            total: 0,
          })
        })

        it.each([
          { range: "2_years", reason: "not a range the read offers" },
          { range: "", reason: "an empty choice" },
          { range: "12_WEEKS", reason: "the codes are lower case" },
        ])("refuses range=$range with 400: $reason", async ({ range }) => {
          expect((await rangedRead(staff, range)).status).toBe(400)
        })

        it("shows staff Busy hours of their own Restaurant only, as the operator sees it (#269)", async () => {
          // Ten days ago always lies in one of the four complete weeks.
          await placedDaysAgo(10, pizzeriaId)
          await placedDaysAgo(10, harness.seeded().burgerId)
          const seen = await staffRead(staff)
          expect(seen.status).toBe(200)
          expect(seen.data.busy_hours.total).toBe(1)
          expect(seen.data.busy_hours.busiest.average).toBe(0.3)
          const own = await adminRead(`?restaurant_id=${pizzeriaId}`)
          expect(figuresOf(seen.data.busy_hours)).toEqual(
            figuresOf(own.data.busy_hours),
          )
        })

        it("keeps the refusals of another Restaurant and revoked staff with a range", async () => {
          const foreign = await rangedRead(
            staff,
            "12_weeks",
            harness.seeded().burgerId,
          )
          expect(foreign.status).toBe(404)

          const member = await signInAsStaffOf(
            pizzeriaId,
            `operations-range-revoked-${Date.now()}@example.test`,
          )
          const { data } = await api.get("/admin/users/me", { headers: admin })
          await revokeRestaurantStaffWorkflow(getContainer()).run({
            input: {
              restaurant_id: pizzeriaId,
              staff_id: member.staffId,
              revoked_by: data.user.id,
            },
          })
          const revoked = await rangedRead(member.headers, "12_weeks")
          expect(revoked.status).toBe(403)
          expect(JSON.stringify(revoked.data)).not.toMatch(/open_orders/)
        })

        it("keeps a deactivated Restaurant's range readable for its staff", async () => {
          await placedDaysAgo(40, pizzeriaId)
          const restaurants = () =>
            getContainer().resolve<RestaurantModuleService>(RESTAURANT_MODULE)
          await restaurants().updateRestaurants({
            id: pizzeriaId,
            is_active: false,
          })
          try {
            const response = await rangedRead(staff, "12_months")
            expect(response.status).toBe(200)
            expect(response.data.placements_per_day.total).toBe(1)
          } finally {
            await restaurants().updateRestaurants({
              id: pizzeriaId,
              is_active: true,
            })
          }
        })
      })

      it("answers 404 for an unknown Restaurant and 400 for an empty choice", async () => {
        expect((await adminRead("?restaurant_id=rest_unknown")).status).toBe(
          404,
        )
        expect((await adminRead("?restaurant_id=")).status).toBe(400)
      })

      /** The SQL of the figures a read sends, not its authorization. */
      const figureQueries = async (run: () => Promise<unknown>) => {
        const knex = getContainer().resolve(
          ContainerRegistrationKeys.PG_CONNECTION,
        )
        const seen: string[] = []
        const capture = ({ sql }: { sql: string }) => {
          if (/^\s*select/i.test(sql) && /count\(|avg\(/i.test(sql))
            seen.push(sql)
        }
        knex.on("query", capture)
        try {
          await run()
        } finally {
          knex.removeListener("query", capture)
        }
        return seen
      }

      it("calculates no operator-only figure for staff (#330)", async () => {
        await delivered()
        const seen = await figureQueries(async () =>
          expect((await staffRead(staff)).status).toBe(200),
        )
        expect(seen).toHaveLength(7)
        expect(seen.join("\n")).not.toMatch(
          /intended_delivery|delivery_attention|refund_obligation|feedback/,
        )
      })

      it.each([
        {
          view: "all Restaurants",
          isScoped: false,
          queries: 13,
          reason: "EP: the platform, with the Customer rating",
        },
        {
          view: "one Restaurant",
          isScoped: true,
          queries: 12,
          reason: "EP: a Restaurant has no Customer rating",
        },
      ])(
        "reads $view in $queries queries (#330; $reason)",
        async ({ isScoped, queries }) => {
          for (const range of ["7_days", "12_months"]) {
            const query = isScoped
              ? `?range=${range}&restaurant_id=${pizzeriaId}`
              : `?range=${range}`
            const seen = await figureQueries(async () =>
              expect((await adminRead(query)).status).toBe(200),
            )
            expect(seen).toHaveLength(queries)
          }
        },
      )

      it("shares one read between simultaneous requests for the same figures, never across scopes, ranges or moments (#330)", async () => {
        const order = await placePaidOrder(pizzeriaId)
        const now = new Date("2026-11-26T12:00:00.000Z")
        const [record] = await operations().listOrderOperations({
          order_id: order.id,
        })
        await operations().updateOrderOperations({
          id: record.id,
          placed_at: new Date("2026-11-26T11:00:00.000Z"),
        })
        const at = (
          scope:
            | { type: "platform" }
            | { type: "restaurant"; restaurant_id: string },
          range: OperationsRange = "7_days",
          moment = now,
        ) =>
          readAdminOperationsWorkflow(getContainer()).run({
            input: { scope, range, now: moment.toISOString() },
          })
        const platform = { type: "platform" } as const
        const shared = await figureQueries(async () => {
          const reads = await Promise.all([
            at(platform),
            at(platform),
            at(platform),
          ])
          for (const { result } of reads)
            expect(result.placements.total).toBe(1)
        })
        expect(shared).toHaveLength(13)

        const [all, burger, months, yesterday] = await Promise.all([
          at(platform),
          at({
            type: "restaurant",
            restaurant_id: harness.seeded().burgerId,
          }),
          at(platform, "12_months"),
          at(platform, "7_days", new Date("2026-11-25T12:00:00.000Z")),
        ])
        expect(all.result.placements.total).toBe(1)
        expect(burger.result.placements.total).toBe(0)
        expect(months.result.placements_per_day.range).toBe("12_months")
        expect(yesterday.result.placements.total).toBe(0)

        // Nothing is kept once it has been read.
        expect((await reject(staff, order.id)).status).toBe(200)
        const after = await at(platform)
        expect(after.result.placements.cancelled.total).toBe(1)
      })

      it("serves every aggregate of the staff read from an index, with no sequential scan", async () => {
        await delivered()
        await placePaidOrder(pizzeriaId)
        const knex = getContainer().resolve(
          ContainerRegistrationKeys.PG_CONNECTION,
        )
        const seen: { sql: string; bindings: unknown[] }[] = []
        // The counts and averages, not the staff lookup that authorizes.
        const capture = (query: { sql: string; bindings: unknown[] }) => {
          if (/^\s*select/i.test(query.sql) && /count|avg|sum/i.test(query.sql))
            seen.push(query)
        }
        knex.on("query", capture)
        try {
          expect((await staffRead(staff)).status).toBe(200)
        } finally {
          knex.removeListener("query", capture)
        }
        expect(seen.length).toBeGreaterThan(0)
        for (const { sql, bindings } of seen) {
          // The test database is tiny, so a sequential scan would be
          // cheaper; ruling it out shows whether an index can serve.
          const plan = (await knex.transaction(async (trx) => {
            await trx.raw("set local enable_seqscan = off")
            const text = sql.replace(/\$\d+/g, "?")
            return trx.raw(`explain ${text}`, bindings as never)
          })) as unknown as { rows: Record<string, string>[] }
          const text = plan.rows.map((row) => row["QUERY PLAN"]).join("\n")
          expect(text).not.toMatch(/Seq Scan/)
        }
      })

      it("keeps the figures readable for staff after the Restaurant is deactivated", async () => {
        await placePaidOrder(pizzeriaId)
        const restaurants = () =>
          getContainer().resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        await restaurants().updateRestaurants({
          id: pizzeriaId,
          is_active: false,
        })
        try {
          const response = await staffRead(staff)
          expect(response.status).toBe(200)
          expect(response.data.placements.total).toBe(1)
        } finally {
          await restaurants().updateRestaurants({
            id: pizzeriaId,
            is_active: true,
          })
        }
      })

      it.each([
        { caller: "foreign_staff", status: 404 },
        { caller: "revoked_staff", status: 403 },
        { caller: "signed_out", status: 401 },
        { caller: "customer", status: 401 },
        { caller: "delivery_agent", status: 401 },
      ] as const)(
        "discloses no figures to $caller",
        async ({ caller, status }) => {
          await placePaidOrder(pizzeriaId)
          const headers = await {
            foreign_staff: async () =>
              (
                await signInAsStaffOf(
                  harness.seeded().burgerId,
                  `operations-foreign-${Date.now()}@example.test`,
                )
              ).headers,
            revoked_staff: async () => {
              const member = await signInAsStaffOf(
                pizzeriaId,
                `operations-revoked-${Date.now()}@example.test`,
              )
              const { data } = await api.get("/admin/users/me", {
                headers: admin,
              })
              await revokeRestaurantStaffWorkflow(getContainer()).run({
                input: {
                  restaurant_id: pizzeriaId,
                  staff_id: member.staffId,
                  revoked_by: data.user.id,
                },
              })
              return member.headers
            },
            signed_out: async () => ({}),
            customer: async () => customer,
            delivery_agent: async () => (await agentFor()).headers,
          }[caller]()

          const response = await staffRead(headers)
          expect(response.status).toBe(status)
          expect(JSON.stringify(response.data)).not.toMatch(/open_orders/)
        },
      )
    })

    it("narrows unassigned deliveries, attention and Full refunds to one Restaurant", async () => {
      await acceptedMinutesAgo(12)
      await sweep()
      const rejected = await placePaidOrder(pizzeriaId)
      const declined = jest
        .spyOn(SystemProviderService.prototype, "refundPayment")
        .mockRejectedValue(new Error("mock provider declined"))
      expect((await reject(staff, rejected.id)).status).toBe(200)
      declined.mockRestore()

      const scoped = async (restaurant_id: string) =>
        (
          await readAdminOperationsWorkflow(getContainer()).run({
            input: {
              scope: { type: "restaurant", restaurant_id },
              now: new Date().toISOString(),
            },
          })
        ).result
      const own = await scoped(pizzeriaId)
      expect(own.unassigned_deliveries).toMatchObject({
        total: 1,
        waiting_over_ten_minutes: 1,
      })
      expect(own.attention.total).toBe(1)
      expect(own.full_refunds).toMatchObject({ failed: 1, pending: 0 })

      const other = await scoped(harness.seeded().burgerId)
      expect(other.unassigned_deliveries.total).toBe(0)
      expect(other.attention.total).toBe(0)
      expect(other.full_refunds.total).toBe(0)
    })

    it.each([
      { caller: "restaurant_staff", reason: "EP: a Restaurant staff token" },
      { caller: "customer", reason: "EP: a Customer token" },
      { caller: "delivery_agent", reason: "EP: a Delivery agent token" },
      { caller: "signed_out", reason: "EP: no credentials" },
    ] as const)("$reason cannot read operations", async ({ caller }) => {
      await placePaidOrder(pizzeriaId)
      const headers = await {
        restaurant_staff: async () => staff,
        customer: async () => customer,
        delivery_agent: async () => (await agentFor()).headers,
        signed_out: async () => ({}),
      }[caller]()

      const response = await read(headers)
      expect(response.status).toBe(401)
      expect(JSON.stringify(response.data)).not.toMatch(/open_orders/)
    })

    it("restores Operations in the shared sidebar first under Search and keeps other preferences", async () => {
      const settings = () =>
        getContainer().resolve<SettingsTypes.ISettingsModuleService>(
          Modules.SETTINGS,
        )
      const operationsNav = async () =>
        (await settings().getSystemDefaultLayoutConfiguration("sidebar"))
          ?.configuration.widgets["core:nav:/operations"]
      // The state the flag left behind where it was off.
      await settings().setSystemDefaultLayoutConfiguration("sidebar", {
        widgets: {
          "core:nav:/products": { order: 2 },
          "core:nav:/operations": { hidden: true },
        },
      })

      await syncOperationsNavigation(getContainer())
      await syncOperationsNavigation(getContainer())
      expect(await operationsNav()).toEqual({ hidden: false, order: -1 })
      expect(
        (await settings().getSystemDefaultLayoutConfiguration("sidebar"))
          ?.configuration.widgets["core:Searchbar"],
      ).toEqual({ order: -2 })
      expect(
        (await settings().getSystemDefaultLayoutConfiguration("sidebar"))
          ?.configuration.widgets["core:nav:/products"],
      ).toEqual({ order: 2 })
    })
  },
})
