import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import SystemProviderService from "@medusajs/payment/dist/providers/system"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import { DELIVERY_MODULE } from "../../src/modules/delivery"
import { ORDER_OPERATION_MODULE } from "../../src/modules/order-operation"
import type OrderOperationModuleService from "../../src/modules/order-operation/service"
import { FEEDBACK_MODULE } from "../../src/modules/feedback"
import type FeedbackModuleService from "../../src/modules/feedback/service"
import type DeliveryModuleService from "../../src/modules/delivery/service"
import { RESTAURANT_FINANCE_MODULE } from "../../src/modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../src/modules/restaurant-finance/service"
import { AGENT_BONUS_MODULE } from "../../src/modules/agent-bonus"
import type AgentBonusModuleService from "../../src/modules/agent-bonus/service"
import {
  copenhagenMonthOf,
  copenhagenMonthPeriod,
} from "../../src/workflows/shared/copenhagen-time"
import { previousMonth } from "../../src/workflows/agent-bonus/calculation"
import { endDeliveryWorkflow } from "../../src/workflows/delivery/terminal"
import { recoverDeliveryFulfillmentsWorkflow } from "../../src/workflows/delivery/native-fulfillment"
import { eventually } from "../helpers/eventually"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"

jest.setTimeout(240000)

medusaIntegrationTestRunner({
  dbName: "medusa_ci_delivery_handover_http",
  env: { JWT_SECRET: "ci-only-delivery-handover-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const {
      placePaidOrder,
      signInAsStaffOf,
      accept,
      startPreparation,
      markReady,
    } = harness
    let pizzeriaId: string
    let staff: Record<string, string>
    beforeEach(async () => {
      ;({ pizzeriaId } = harness.seeded())
      staff = (await signInAsStaffOf(pizzeriaId, "handover-staff@example.test"))
        .headers
    })

    const delivery = () =>
      getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const query = () => getContainer().resolve(ContainerRegistrationKeys.QUERY)
    const tokenFor = (actor_id: string, actor_type: string) =>
      `Bearer ${generateJwtToken(
        { actor_id, actor_type, auth_identity_id: "auth_test" },
        {
          secret: getContainer().resolve(
            ContainerRegistrationKeys.CONFIG_MODULE,
          ).projectConfig.http.jwtSecret,
          expiresIn: "1h",
        },
      )}`
    let agents = 0
    const agentFor = async () => {
      agents += 1
      const agent = await delivery().createDeliveryAgents({
        name: `Handover agent ${agents}`,
        email: `handover-agent-${agents}@example.test`,
        status: "authorized",
        invited_by: "operator",
      })
      await delivery().createDeliveryAgentAreas([
        { agent_id: agent.id, postal_code: "2200" },
      ])
      return {
        id: agent.id,
        headers: { authorization: tokenFor(agent.id, "delivery_agent") },
      }
    }
    type Agent = Awaited<ReturnType<typeof agentFor>>
    let requests = 0
    const post = (
      path: string,
      headers: Record<string, string>,
      body: Record<string, unknown>,
    ) => api.post(path, body, { headers, validateStatus: () => true })
    const get = (path: string, headers: Record<string, string>) =>
      api.get(path, { headers, validateStatus: () => true })
    const claim = (headers: Record<string, string>, orderId: string) =>
      post(`/partner/delivery-agent/available/${orderId}/claim`, headers, {
        request_id: `claim-${++requests}`,
      })
    const pickup = (headers: Record<string, string>, orderId: string) =>
      post(`/partner/deliveries/${orderId}/pickup`, headers, {
        request_id: `pickup-${++requests}`,
      })
    const deliver = (
      headers: Record<string, string>,
      orderId: string,
      body: Record<string, unknown> = { request_id: `deliver-${++requests}` },
    ) => post(`/partner/deliveries/${orderId}/deliver`, headers, body)
    const current = (headers: Record<string, string>) =>
      get("/partner/delivery-agent/current", headers)
    const history = (headers: Record<string, string>, search = "") =>
      get(`/partner/delivery-agent/history${search}`, headers)
    const historyEntry = (headers: Record<string, string>, orderId: string) =>
      get(`/partner/delivery-agent/history/${orderId}`, headers)

    /** A ready Order the agent claimed and, unless told otherwise, collected. */
    const collectedOrder = async (
      agent?: Agent,
      { collected = true }: { collected?: boolean } = {},
    ) => {
      const order = await placePaidOrder(pizzeriaId)
      expect((await accept(staff, order.id)).status).toBe(200)
      const responsible = agent ?? (await agentFor())
      expect((await claim(responsible.headers, order.id)).status).toBe(200)
      expect((await startPreparation(staff, order.id)).status).toBe(200)
      expect((await markReady(staff, order.id)).status).toBe(200)
      if (collected) {
        expect((await pickup(responsible.headers, order.id)).status).toBe(200)
        // The pickup's native fulfillment runs after its answer (#285).
        await eventually(async () => {
          const [record] = await delivery().listIntendedDeliveries({
            order_id: order.id,
          })
          return record?.native_fulfillment_id
        })
      }
      return { order, agent: responsible }
    }
    const nativeFulfillments = async (order_id: string) => {
      const { data } = await query().graph({
        entity: "order",
        fields: ["fulfillments.id", "fulfillments.delivered_at"],
        filters: { id: order_id },
      })
      return (
        (
          data[0] as unknown as {
            fulfillments?: { id: string; delivered_at: string | null }[]
          }
        ).fulfillments ?? []
      )
    }

    const nativeDelivered = (order_id: string) =>
      eventually(async () => {
        const [record] = await delivery().listIntendedDeliveries({ order_id })
        return record?.native_delivered_at
      })

    describe("POST /partner/deliveries/:id/deliver", () => {
      it("records the responsible agent's confirmed handover once, frees capacity for new work and marks the native fulfillment delivered", async () => {
        const { order, agent } = await collectedOrder()
        expect((await current(agent.headers)).data.delivery).toMatchObject({
          allowed_actions: ["record_arrival", "confirm_handover"],
        })

        const started = Date.now()
        const delivered = await deliver(agent.headers, order.id, {
          request_id: "handover-tap",
        })
        expect(delivered.status).toBe(200)
        const entry = delivered.data.delivery
        expect(entry).toMatchObject({
          order_id: order.id,
          outcome: "delivered",
          picked_up_at: expect.any(String),
        })
        expect(new Date(entry.ended_at).getTime()).toBeGreaterThanOrEqual(
          started - 1000,
        )

        // A double tap or a retry after a lost response keeps the original.
        for (const request_id of ["handover-tap", "handover-second-tap"]) {
          const repeat = await deliver(agent.headers, order.id, { request_id })
          expect(repeat.status).toBe(200)
          expect(repeat.data.delivery).toEqual(entry)
        }

        // The phone shows no current work and the agent may claim again.
        expect((await current(agent.headers)).data.delivery).toBeNull()
        await collectedOrder(agent, { collected: false })

        // The historical responsibility and milestones stay.
        const [record] = await delivery().listIntendedDeliveries({
          order_id: order.id,
        })
        expect(record).toMatchObject({
          assigned_agent_id: agent.id,
          assigned_by: agent.id,
          picked_up_by: agent.id,
          active_agent_id: null,
          terminal_outcome: "delivered",
          terminal_by: agent.id,
          handover_request_id: "handover-tap",
        })
        // Medusa's fulfillment is marked delivered after the answer (#285).
        await nativeDelivered(order.id)
        const fulfillments = await nativeFulfillments(order.id)
        expect(fulfillments).toHaveLength(1)
        expect(fulfillments[0].delivered_at).toBeTruthy()
        const admin = await api.get(
          `/admin/orders/${order.id}?fields=fulfillment_status`,
          { headers: harness.seeded().admin },
        )
        expect(admin.data.order.fulfillment_status).toBe("delivered")
      })

      it("refuses handover before pickup, by other agents, other actors and on unknown Orders without ending anything", async () => {
        const { order, agent } = await collectedOrder(undefined, {
          collected: false,
        })
        expect((await current(agent.headers)).data.delivery).toMatchObject({
          allowed_actions: ["confirm_pickup"],
        })
        const early = await deliver(agent.headers, order.id)
        expect(early.status).toBe(400)
        expect(early.data.code).toBe("pickup_not_recorded")

        expect((await pickup(agent.headers, order.id)).status).toBe(200)
        const other = await agentFor()
        const foreign = await deliver(other.headers, order.id)
        expect(foreign.status).toBe(400)
        expect(foreign.data.code).toBe("delivery_not_responsible")
        // The refusal carries no Customer or agent details.
        expect(Object.keys(foreign.data).sort()).toEqual([
          "code",
          "message",
          "type",
        ])

        // Restaurant staff and anonymous callers are not delivery agents.
        expect((await deliver(staff, order.id)).status).toBe(401)
        expect((await deliver({}, order.id)).status).toBe(401)
        expect((await deliver(agent.headers, "order_unknown")).status).toBe(404)
        // The body sets nothing but the retry identity: no time, location or proof.
        for (const extra of [
          { delivered_at: "2020-01-01T00:00:00Z" },
          { latitude: 55.7, longitude: 12.5 },
          { photo: "data:image/png;base64,AAAA" },
        ]) {
          const forged = await deliver(agent.headers, order.id, {
            request_id: "forged",
            ...extra,
          })
          expect(forged.status).toBe(400)
        }

        const [record] = await delivery().listIntendedDeliveries({
          order_id: order.id,
        })
        expect(record).toMatchObject({
          terminal_outcome: null,
          active_agent_id: agent.id,
        })
      })

      it("refuses a revoked agent and a retry identity used for another delivery", async () => {
        const first = await collectedOrder()
        const second = await collectedOrder()
        expect(
          (
            await deliver(first.agent.headers, first.order.id, {
              request_id: "shared-handover",
            })
          ).status,
        ).toBe(200)
        const reused = await deliver(second.agent.headers, second.order.id, {
          request_id: "shared-handover",
        })
        expect(reused.status).toBe(409)
        expect(reused.data.code).toBe("handover_request_reused")

        await delivery().revokeAgent({
          agent_id: second.agent.id,
          revoked_by: "operator",
        })
        expect(
          (await deliver(second.agent.headers, second.order.id)).status,
        ).toBe(403)
        // Revoked access also ends reading the history.
        expect((await history(second.agent.headers)).status).toBe(403)
        const [record] = await delivery().listIntendedDeliveries({
          order_id: second.order.id,
        })
        expect(record.terminal_outcome).toBeNull()
      })

      it("records one handover when competing requests arrive at once", async () => {
        const { order, agent } = await collectedOrder()
        const results = await Promise.all(
          ["race-a", "race-b", "race-c"].map((request_id) =>
            deliver(agent.headers, order.id, { request_id }),
          ),
        )
        expect(results.map(({ status }) => status)).toEqual([200, 200, 200])
        expect(
          new Set(results.map(({ data }) => data.delivery.ended_at)).size,
        ).toBe(1)
        await nativeDelivered(order.id)
        const fulfillments = await nativeFulfillments(order.id)
        expect(fulfillments).toHaveLength(1)
        expect(fulfillments[0].delivered_at).toBeTruthy()
      })

      it("refuses a stale decision with delivery_changed and keeps the original outcome, even if the locks were lost", async () => {
        const { order, agent } = await collectedOrder()
        const delivered = await deliver(agent.headers, order.id)
        expect(delivered.status).toBe(200)
        const stale = await delivery().endDelivery(
          {
            order_id: order.id,
            outcome: "cancelled",
            actor_id: "system",
            order_active: false,
            now: new Date(Date.now() + 60000),
          },
          () => ({ outcome: "end" }),
        )
        expect(stale.decision).toEqual({
          outcome: "refused",
          code: "delivery_changed",
        })
        const entry = await historyEntry(agent.headers, order.id)
        expect(entry.data.delivery).toEqual(delivered.data.delivery)
      })
    })

    describe("the shared terminal boundary for cancellation and failure", () => {
      it("ends active work with the authoritative outcome, frees capacity and blocks later handover, keeping history", async () => {
        const { order, agent } = await collectedOrder()
        const { result } = await endDeliveryWorkflow(getContainer()).run({
          input: {
            order_id: order.id,
            outcome: "cancelled",
            actor_id: "system",
          },
        })
        expect(result).toEqual({ outcome: "end" })
        // A repeat keeps the original outcome.
        const repeat = await endDeliveryWorkflow(getContainer()).run({
          input: { order_id: order.id, outcome: "failed", actor_id: "user_1" },
        })
        expect(repeat.result).toEqual({
          outcome: "already_ended",
          terminal_outcome: "cancelled",
        })

        expect((await current(agent.headers)).data.delivery).toBeNull()
        const late = await deliver(agent.headers, order.id)
        expect(late.status).toBe(400)
        expect(late.data.code).toBe("delivery_not_active")
        const entry = await historyEntry(agent.headers, order.id)
        expect(entry.data.delivery).toMatchObject({
          outcome: "cancelled",
          picked_up_at: expect.any(String),
        })
        // Cancelled work is never marked delivered natively.
        expect(
          (await nativeFulfillments(order.id)).map(
            ({ delivered_at }) => delivered_at,
          ),
        ).toEqual([null])
        await collectedOrder(agent, { collected: false })
      })

      it("never rewrites a delivered outcome as cancelled", async () => {
        const { order, agent } = await collectedOrder()
        expect((await deliver(agent.headers, order.id)).status).toBe(200)
        const { result } = await endDeliveryWorkflow(getContainer()).run({
          input: {
            order_id: order.id,
            outcome: "cancelled",
            actor_id: "system",
          },
        })
        expect(result).toEqual({
          outcome: "already_ended",
          terminal_outcome: "delivered",
        })
      })

      it("leaves an Order without accepted work alone", async () => {
        const order = await placePaidOrder(pizzeriaId)
        const { result } = await endDeliveryWorkflow(getContainer()).run({
          input: {
            order_id: order.id,
            outcome: "cancelled",
            actor_id: "system",
          },
        })
        expect(result).toEqual({ outcome: "no_delivery" })
      })
    })

    describe("recovery of native delivery owed by a handover", () => {
      it("marks the fulfillment delivered after an interruption between the outcome and synchronization", async () => {
        const { order, agent } = await collectedOrder()
        // The outcome committed; the process stopped before native sync.
        const [record] = await delivery().listIntendedDeliveries({
          order_id: order.id,
        })
        await delivery().updateIntendedDeliveries({
          id: record.id,
          terminal_outcome: "delivered",
          terminal_at: new Date(),
          terminal_by: agent.id,
          active_agent_id: null,
        })
        expect((await nativeFulfillments(order.id))[0].delivered_at).toBeNull()

        const recover = () =>
          recoverDeliveryFulfillmentsWorkflow(getContainer()).run({ input: {} })
        expect((await recover()).result.synced).toContain(order.id)
        expect(
          (await nativeFulfillments(order.id))[0].delivered_at,
        ).toBeTruthy()
        // A second sweep owes nothing more.
        expect((await recover()).result.synced).not.toContain(order.id)
      })
    })

    describe("GET /partner/delivery-agent/bonus", () => {
      it("limits provisional points to authorized agents' own delivered Orders and hides the route when disabled", async () => {
        const flags = getContainer().resolve<FlagRouter>(
          ContainerRegistrationKeys.FEATURE_FLAG_ROUTER,
        )
        const agent = await agentFor()
        const other = await agentFor()
        const request = (headers: Record<string, string>) =>
          get("/partner/delivery-agent/bonus", headers)
        // The workspace shows the Bonus link from the session, so it never
        // asks the hidden route on every render (#252).
        const bonusFeature = async () =>
          (await get("/partner/delivery-agent/me", agent.headers)).data.features
        flags.setFlag("agent_bonus", false)
        expect((await request(agent.headers)).status).toBe(404)
        expect(await bonusFeature()).toEqual({ agent_bonus: false })
        flags.setFlag("agent_bonus", true)
        try {
          expect(await bonusFeature()).toEqual({ agent_bonus: true })
          expect((await request(agent.headers)).data.deliveries).toEqual([])
          const first = await collectedOrder(agent)
          expect((await deliver(agent.headers, first.order.id)).status).toBe(
            200,
          )
          const operationService =
            getContainer().resolve<OrderOperationModuleService>(
              ORDER_OPERATION_MODULE,
            )
          const [operation] = await operationService.listOrderOperations({
            order_id: first.order.id,
          })
          await operationService.updateOrderOperations({
            id: operation.id,
            financial_basis: {
              basis_version: 1,
              currency_code: "dkk",
              order_version: 1,
              terms: {
                terms_version: "common_mvp_v1",
                agreement_id: "agreement_1",
                agreed_at: new Date().toISOString(),
                prices_include_vat: true,
                vat_rate: "0.25",
                commission_tiers: [],
                monthly_service_fee: { amount: "100", currency_code: "dkk" },
              },
              lines: [
                {
                  line_item_id: "line_1",
                  variant_id: null,
                  quantity: "1",
                  unit_price_including_vat: "250",
                },
              ],
            },
          })
          await getContainer()
            .resolve<FeedbackModuleService>(FEEDBACK_MODULE)
            .createFeedbacks({
              order_id: first.order.id,
              customer_id: harness.seeded().customerId,
              restaurant_id: pizzeriaId,
              agent_id: agent.id,
              delivered_at: new Date(),
              food_rating: 1,
              experience_rating: 2,
              agent_rating: 5,
            })
          const second = await collectedOrder(other)
          expect((await deliver(other.headers, second.order.id)).status).toBe(
            200,
          )
          const [firstBasis] = await operationService.listOrderOperations({
            order_id: first.order.id,
          })
          const [secondBasis] = await operationService.listOrderOperations({
            order_id: second.order.id,
          })
          await operationService.updateOrderOperations({
            id: secondBasis.id,
            financial_basis: firstBasis.financial_basis,
          })
          const otherResponse = await request(other.headers)
          expect(
            otherResponse.data.deliveries[0].calculation.rating_bonus,
          ).toBe(false)
          const cancelled = await collectedOrder(agent)
          await endDeliveryWorkflow(getContainer()).run({
            input: {
              order_id: cancelled.order.id,
              outcome: "cancelled",
              actor_id: "system",
            },
          })
          const response = await request(agent.headers)
          expect(response.status).toBe(200)
          expect(response.data.status).toBe("provisional")
          expect(response.data.deliveries).toHaveLength(1)
          expect(response.data.deliveries[0].calculation).toMatchObject({
            food_value: "200",
            rating_bonus: true,
            points: expect.stringMatching(/^(220|275)$/),
          })
          expect(JSON.stringify(response.data)).not.toMatch(
            /customer|agent_rating|food_rating|experience_rating/,
          )
          await operationService.updateOrderOperations({
            id: operation.id,
            financial_basis: null,
          })
          expect(
            (await request(agent.headers)).data.deliveries[0].calculation,
          ).toBeNull()
          expect((await request({})).status).toBe(401)
          expect((await request(staff)).status).toBe(401)
          await delivery().updateDeliveryAgents({
            id: agent.id,
            status: "revoked",
          })
          expect((await request(agent.headers)).status).toBe(403)
        } finally {
          flags.setFlag("agent_bonus", false)
        }
      })
    })

    describe("GET /partner/delivery-agent/bonus estimate", () => {
      const finance = () =>
        getContainer().resolve<RestaurantFinanceModuleService>(
          RESTAURANT_FINANCE_MODULE,
        )
      let facts = 0
      /** One #52 journal fact, recorded through the finance module's API. */
      const recordFact = (
        original_month: string,
        entry: {
          kind:
            | "delivered_order"
            | "prepared_food_compensation"
            | "service_fee_difference"
          food_credit?: string
          commission?: string
          service_fee?: string
          funded_by?: "customer" | "mtogo"
        },
      ) =>
        finance().recognizeSource({
          receipt: {
            source_kind:
              entry.kind === "delivered_order"
                ? "order_delivered"
                : entry.kind === "prepared_food_compensation"
                  ? "prepared_food_credit"
                  : "service_fee_difference",
            source_id: `bonus-fact-${++facts}`,
            restaurant_id: pizzeriaId,
            order_id: null,
            outcome: "delivered",
            occurred_at: new Date(),
            original_month,
            posted_at: new Date(),
            posting_month: original_month,
            terms_version: "common_mvp_v1",
            currency_code: "dkk",
            evidence: {},
            payload_digest: `bonus-fact-${facts}`,
          },
          entry: {
            food_credit: "0",
            commission: "0",
            funded_by: "customer",
            ...entry,
          },
        })

      const request = (headers: Record<string, string>) =>
        get("/partner/delivery-agent/bonus", headers)
      /** Runs a test with the default-off `agent_bonus` flag on. */
      const withBonusFlag = async (test: () => Promise<void>) => {
        const flags = getContainer().resolve<FlagRouter>(
          ContainerRegistrationKeys.FEATURE_FLAG_ROUTER,
        )
        flags.setFlag("agent_bonus", true)
        try {
          await test()
        } finally {
          flags.setFlag("agent_bonus", false)
        }
      }
      const handOver = async (responsible: Agent) => {
        const { order } = await collectedOrder(responsible)
        expect((await deliver(responsible.headers, order.id)).status).toBe(200)
      }

      it("estimates the agent's own share of this month's pool funded from commission after losses, without funding inputs", async () => {
        const month = copenhagenMonthOf(new Date())
        const agent = await agentFor()
        const other = await agentFor()
        await withBonusFlag(async () => {
          // MTOGO-funded compensation; a refund obligation is never read.
          await recordFact(month, {
            kind: "prepared_food_compensation",
            food_credit: "300",
            funded_by: "mtogo",
          })
          for (const responsible of [agent, other]) await handOver(responsible)
          // Each handover booked its own commission of DKK 4.56 (#227).
          const booked = await finance().listFinanceJournalEntries({
            kind: "delivered_order",
            original_month: month,
          })
          expect(booked.map((entry) => entry.commission)).toEqual([4.56, 4.56])

          const unfunded = await request(agent.headers)
          expect(unfunded.status).toBe(200)
          expect(unfunded.data).toMatchObject({
            pool: "none",
            estimate: null,
            deliveries: [expect.objectContaining({ amount: null })],
          })

          // Commission to DKK 1,100.01, a DKK 100 reversal and facts that never
          // fund: a service fee and an earlier month's commission.
          await recordFact(month, {
            kind: "delivered_order",
            food_credit: "18000",
            commission: "1090.89",
          })
          await recordFact(month, {
            kind: "delivered_order",
            commission: "-100",
          })
          await recordFact(month, {
            kind: "service_fee_difference",
            service_fee: "100",
          })
          await recordFact("2020-01", {
            kind: "delivered_order",
            commission: "5000",
          })

          // Balance DKK 700.01, pool DKK 140.002 shared by two equal agents:
          // 70.001 each, rounded down.
          const funded = await request(agent.headers)
          expect(funded.data).toMatchObject({
            status: "provisional",
            pool: "funded",
            estimate: { amount: "70", delivery_count: 1 },
            deliveries: [
              expect.objectContaining({
                calculation: expect.objectContaining({ food_value: "76" }),
                amount: "70",
              }),
            ],
          })
          expect(funded.data.calculated_at).toEqual(expect.any(String))
          expect(JSON.stringify(funded.data)).not.toMatch(
            /commission|compensation|reversal|balance|"140|all_points|agent_id/,
          )
          expect((await request(other.headers)).data.estimate).toEqual({
            amount: "70",
            delivery_count: 1,
          })
        })
      })

      it("lowers funding by a cancelled Order's MTOGO-funded credit only, never by the refund still owed to the Customer", async () => {
        const month = copenhagenMonthOf(new Date())
        const agent = await agentFor()
        await withBonusFlag(async () => {
          await handOver(agent)
          // The handover's DKK 4.56 brings commission to DKK 1,000.00: pool 200.
          await recordFact(month, {
            kind: "delivered_order",
            commission: "995.44",
          })
          expect((await request(agent.headers)).data.estimate).toEqual({
            amount: "200",
            delivery_count: 1,
          })

          // An operator cancels prepared food; the Customer's refund fails
          // and stays owed.
          const order = await placePaidOrder(pizzeriaId)
          expect((await accept(staff, order.id)).status).toBe(200)
          expect((await startPreparation(staff, order.id)).status).toBe(200)
          const declined = jest
            .spyOn(SystemProviderService.prototype, "refundPayment")
            .mockRejectedValue(new Error("mock provider declined"))
          try {
            const cancelled = await post(
              `/admin/orders/${order.id}/operator-cancel`,
              harness.seeded().admin,
              { reason: "Restaurant lost power" },
            )
            expect(cancelled.status).toBe(200)
          } finally {
            declined.mockRestore()
          }
          const [owed] = await harness
            .operations()
            .listRefundObligations({ order_id: order.id })
          expect(owed.status).toBe("failed")
          expect(Number(owed.amount)).toBeGreaterThan(76)
          const credits = await finance().listFinanceJournalEntries({
            kind: "prepared_food_compensation",
            original_month: month,
          })
          expect(
            credits.map(({ food_credit, funded_by }) => ({
              food_credit,
              funded_by,
            })),
          ).toEqual([{ food_credit: 76, funded_by: "mtogo" }])

          // Balance 1,000 - 76 = 924, pool 184.80: the owed refund never counts.
          expect((await request(agent.headers)).data.estimate).toEqual({
            amount: "184.8",
            delivery_count: 1,
          })
        })
      })

      it("shares a DKK 100.00 pool between three equal agents as DKK 33.33 each", async () => {
        const month = copenhagenMonthOf(new Date())
        const trio = [await agentFor(), await agentFor(), await agentFor()]
        await withBonusFlag(async () => {
          for (const responsible of trio) await handOver(responsible)
          // Three handovers booked DKK 13.68; commission DKK 500.00, pool 100.
          await recordFact(month, {
            kind: "delivered_order",
            commission: "486.32",
          })
          // MTOGO retains the 0.01 that rounding down leaves.
          for (const { headers } of trio)
            expect((await request(headers)).data.estimate).toEqual({
              amount: "33.33",
              delivery_count: 1,
            })
        })
      })

      it("counts last month's Carried loss and late facts only once last month is finalized", async () => {
        const month = copenhagenMonthOf(new Date())
        const lastMonth = previousMonth(month)
        const agent = await agentFor()
        await withBonusFlag(async () => {
          await handOver(agent)
          // The handover's DKK 4.56 brings commission to DKK 1,000.00.
          await recordFact(month, {
            kind: "delivered_order",
            commission: "995.44",
          })
          // Last month's compensation, recorded after its cut-off below.
          await recordFact(lastMonth, {
            kind: "prepared_food_compensation",
            food_credit: "100",
            funded_by: "mtogo",
          })
          // Until its 8th, last month's facts and loss stay there: pool 200.
          expect((await request(agent.headers)).data.estimate).toEqual({
            amount: "200",
            delivery_count: 1,
          })

          await getContainer()
            .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
            .finalizeMonth({
              month: lastMonth,
              cut_off_at: copenhagenMonthPeriod(month).starts_at,
              commission: "100",
              reversals: "0",
              compensation: "500",
              carried_loss_in: "0",
              balance: "-400",
              pool: null,
              all_points: "0",
              dkk_per_point: null,
              total_awarded: "0",
              retained_remainder: "0",
              carried_loss_out: "400",
              evidence_warning: null,
              awards: [],
            })
          // Balance 1,000 - 100 late compensation - 400 Carried loss = 500,
          // pool 100.
          expect((await request(agent.headers)).data.estimate).toEqual({
            amount: "100",
            delivery_count: 1,
          })
        })
      })
    })

    describe("GET /partner/delivery-agent/history", () => {
      it("lists only the agent's own ended work, newest first and paged, without Customer contact or destination", async () => {
        const agent = await agentFor()
        const ended: string[] = []
        for (let i = 0; i < 3; i++) {
          const { order } = await collectedOrder(agent)
          expect((await deliver(agent.headers, order.id)).status).toBe(200)
          ended.push(order.id)
        }
        // Active work and another agent's work are not history.
        const active = await collectedOrder(agent)
        const other = await collectedOrder()
        expect(
          (await deliver(other.agent.headers, other.order.id)).status,
        ).toBe(200)

        const first = await history(agent.headers, "?limit=2")
        expect(first.status).toBe(200)
        expect(first.data.deliveries.map(({ order_id }) => order_id)).toEqual([
          ended[2],
          ended[1],
        ])
        expect(first.data.has_more).toBe(true)
        const second = await history(agent.headers, "?limit=2&offset=2")
        expect(second.data.deliveries.map(({ order_id }) => order_id)).toEqual([
          ended[0],
        ])
        expect(second.data.has_more).toBe(false)

        const entry = first.data.deliveries[0]
        expect(Object.keys(entry).sort()).toEqual(
          [
            "id",
            "order_id",
            "order_reference",
            "restaurant_name",
            "pickup_address",
            "accepted_at",
            "assigned_at",
            "assignment_source",
            "picked_up_at",
            "ended_at",
            "outcome",
          ].sort(),
        )
        const { data } = await query().graph({
          entity: "order",
          fields: ["shipping_address.phone", "shipping_address.address_1"],
          filters: { id: ended[2] },
        })
        const address = (
          data[0] as { shipping_address: { phone: string; address_1: string } }
        ).shipping_address
        const text = JSON.stringify(first.data)
        // The fixture always has a Customer phone, so this check never skips.
        expect(address.phone).toBeTruthy()
        expect(text).not.toContain(address.address_1)
        expect(text).not.toContain(address.phone)

        // The detail route keeps the same privacy and ownership.
        const detail = await historyEntry(agent.headers, ended[2])
        expect(detail.status).toBe(200)
        expect(detail.data.delivery).toEqual(entry)
        expect(JSON.stringify(detail.data)).not.toContain(address.phone)
        for (const orderId of [
          other.order.id,
          active.order.id,
          "order_unknown",
        ]) {
          const hidden = await historyEntry(agent.headers, orderId)
          expect(hidden.status).toBe(404)
          expect(JSON.stringify(hidden.data)).not.toContain(address.address_1)
          expect(JSON.stringify(hidden.data)).not.toContain(address.phone)
        }
        expect((await history(staff)).status).toBe(401)
        expect((await history(agent.headers, "?limit=0")).status).toBe(400)
      })

      it("answers an agent without completed work with an empty page", async () => {
        const agent = await agentFor()
        const empty = await history(agent.headers)
        expect(empty.status).toBe(200)
        expect(empty.data).toMatchObject({ deliveries: [], has_more: false })
      })
    })

    describe("GET /store/orders/:id/progress", () => {
      it("shows the owning Customer the committed delivery milestones, without the agent's identity", async () => {
        const { order, agent } = await collectedOrder()
        const { customer } = harness.seeded()
        const before = await harness.progress(customer, order.id)
        expect(before.status).toBe(200)
        expect(before.data.progress.delivery).toMatchObject({
          assigned_at: expect.any(String),
          picked_up_at: expect.any(String),
          delivered_at: null,
          outcome: null,
        })

        const delivered = await deliver(agent.headers, order.id)
        const after = await harness.progress(customer, order.id)
        expect(after.data.progress.delivery).toEqual({
          assigned_at: expect.any(String),
          picked_up_at: delivered.data.delivery.picked_up_at,
          delivered_at: delivered.data.delivery.ended_at,
          ended_at: delivered.data.delivery.ended_at,
          outcome: "delivered",
        })
        // Paid placement facts stay as they were.
        expect(after.data.progress).toMatchObject({
          order_id: order.id,
          placed_at: expect.any(String),
          state: "ready",
        })
        expect(JSON.stringify(after.data)).not.toContain(agent.id)
      })
    })
  },
})
