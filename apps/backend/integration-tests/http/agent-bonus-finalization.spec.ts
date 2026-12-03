import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import { AGENT_BONUS_MODULE } from "../../src/modules/agent-bonus"
import type AgentBonusModuleService from "../../src/modules/agent-bonus/service"
import { DELIVERY_MODULE } from "../../src/modules/delivery"
import type DeliveryModuleService from "../../src/modules/delivery/service"
import { FEEDBACK_MODULE } from "../../src/modules/feedback"
import type FeedbackModuleService from "../../src/modules/feedback/service"
import { RESTAURANT_FINANCE_MODULE } from "../../src/modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../src/modules/restaurant-finance/service"
import { finalizeAgentBonusesWorkflow } from "../../src/workflows/agent-bonus/finalize"
import {
  copenhagenMidnight,
  copenhagenMonthOf,
  copenhagenMonthPeriod,
  copenhagenParts,
} from "../../src/workflows/shared/copenhagen-time"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"

jest.setTimeout(240000)

/** Fakes only the clock, so the database driver's timers keep running. */
const atClock = async <T>(now: Date, run: () => Promise<T>) => {
  jest.useFakeTimers({
    now,
    doNotFake: [
      "nextTick",
      "setImmediate",
      "clearImmediate",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "performance",
      "queueMicrotask",
    ],
  })
  try {
    return await run()
  } finally {
    jest.useRealTimers()
  }
}

medusaIntegrationTestRunner({
  dbName: "medusa_ci_agent_bonus_finalization_http",
  env: { JWT_SECRET: "ci-only-agent-bonus-finalization", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils, dbConnection }) => {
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
      staff = (await signInAsStaffOf(pizzeriaId, "bonus-staff@example.test"))
        .headers
    })

    const delivery = () =>
      getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const bonus = () =>
      getContainer().resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
    const finance = () =>
      getContainer().resolve<RestaurantFinanceModuleService>(
        RESTAURANT_FINANCE_MODULE,
      )
    const tokenFor = (actor_id: string) =>
      `Bearer ${generateJwtToken(
        {
          actor_id,
          actor_type: "delivery_agent",
          auth_identity_id: "auth_test",
        },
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
        name: `Bonus agent ${agents}`,
        email: `bonus-agent-${agents}@example.test`,
        status: "authorized",
        invited_by: "operator",
      })
      await delivery().createDeliveryAgentAreas([
        { agent_id: agent.id, postal_code: "2200" },
      ])
      return { id: agent.id, headers: { authorization: tokenFor(agent.id) } }
    }
    type Agent = Awaited<ReturnType<typeof agentFor>>
    let requests = 0
    const post = (path: string, headers: Record<string, string>) =>
      api.post(
        path,
        { request_id: `bonus-${++requests}` },
        { headers, validateStatus: () => true },
      )
    /** A delivered Order handed over now by the agent: DKK 76 food value. */
    const handOver = async (agent: Agent) => {
      const order = await placePaidOrder(pizzeriaId)
      expect((await accept(staff, order.id)).status).toBe(200)
      expect(
        (
          await post(
            `/partner/delivery-agent/available/${order.id}/claim`,
            agent.headers,
          )
        ).status,
      ).toBe(200)
      expect((await startPreparation(staff, order.id)).status).toBe(200)
      expect((await markReady(staff, order.id)).status).toBe(200)
      for (const step of ["pickup", "deliver"])
        expect(
          (await post(`/partner/deliveries/${order.id}/${step}`, agent.headers))
            .status,
        ).toBe(200)
      return order.id
    }
    const rate = (order_id: string, agent: Agent, agent_rating: number) =>
      getContainer()
        .resolve<FeedbackModuleService>(FEEDBACK_MODULE)
        .createFeedbacks({
          order_id,
          customer_id: harness.seeded().customerId,
          restaurant_id: pizzeriaId,
          agent_id: agent.id,
          delivered_at: new Date(),
          food_rating: 3,
          experience_rating: 3,
          agent_rating,
        })
    let facts = 0
    /** One #52 journal fact, recorded through the finance module's API. */
    const recordFact = (
      original_month: string,
      entry: {
        kind: "delivered_order" | "prepared_food_compensation"
        commission?: string
        food_credit?: string
        funded_by?: "customer" | "mtogo"
      },
    ) =>
      finance().recognizeSource({
        receipt: {
          source_kind:
            entry.kind === "delivered_order"
              ? "order_delivered"
              : "prepared_food_credit",
          source_id: `finalization-fact-${++facts}`,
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
          payload_digest: `finalization-fact-${facts}`,
        },
        entry: {
          food_credit: "0",
          commission: "0",
          funded_by: "customer",
          ...entry,
        },
      })
    // The months are relative to the real clock: deliveries go through the
    // HTTP routes, which stamp the server's time, and finance facts default to
    // it. Each test then sets the run's current time explicitly from them.
    const finalize = (now: Date) =>
      finalizeAgentBonusesWorkflow(getContainer())
        .run({ input: { now } })
        .then(({ result }) => result.finalized)
    /** 00:00 Copenhagen time on the 8th of the month after `month`. */
    const eighthAfter = (month: string) => {
      const next = copenhagenParts(copenhagenMonthPeriod(month).ends_at)
      return copenhagenMidnight(next.year, next.month, 8)
    }
    /** The calendar month after `month`. */
    const monthAfter = (month: string) =>
      copenhagenMonthOf(copenhagenMonthPeriod(month).ends_at)
    const DAY = 86400000
    /** A stored month's funding and Carried loss, as exact strings. */
    const fundingOf = async (month: string) => {
      const record = await storedMonth(month)
      return {
        commission: exact(record.raw_commission),
        compensation: exact(record.raw_compensation),
        carried_loss_in: exact(record.raw_carried_loss_in),
        balance: exact(record.raw_balance),
        pool: exact(record.raw_pool),
        carried_loss_out: exact(record.raw_carried_loss_out),
      }
    }
    const storedMonth = async (month: string) => {
      const [record] = await bonus().listBonusMonths({ month })
      return record
    }
    let countedDeliveries = 0
    /** A delivered Order an award counts, as finalization stores it. */
    const counted = (points: string) => ({
      delivery_id: `idel_counted_${++countedDeliveries}`,
      order_reference: countedDeliveries,
      handover_at: new Date("2026-01-15T18:30:00Z"),
      picked_up_at: new Date("2026-01-15T18:00:00Z"),
      food_value: points,
      time_bonus: false,
      rating_bonus: false,
      points,
    })
    const storedAwards = async (month: string) =>
      (await bonus().listBonusAwards({ month })).map((award) => ({
        agent_id: award.agent_id,
        delivery_count: award.delivery_count,
        points: award.raw_points.value,
        amount: award.raw_amount.value,
      }))
    /** A stored bigNumber's exact decimal string. */
    const exact = (raw: Record<string, unknown> | null | undefined) =>
      (raw?.value as string | undefined) ?? null
    const agentBonusFlag = () =>
      getContainer()
        .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
        .isFeatureEnabled("agent_bonus")

    it("finalizes nothing before 00:00 Copenhagen on the 8th, then the previous month once with its funding, pool and awards, while the flag is off", async () => {
      expect(agentBonusFlag()).toBe(false)
      const month = copenhagenMonthOf(new Date())
      const eighth = eighthAfter(month)
      const rated = await agentFor()
      const other = await agentFor()
      await rate(await handOver(rated), rated, 5)
      await handOver(other)
      // The handovers booked DKK 9.12; commission DKK 1,000.00, a DKK 100
      // reversal and DKK 400 MTOGO-funded compensation: balance 500, pool 100.
      await recordFact(month, { kind: "delivered_order", commission: "990.88" })
      await recordFact(month, { kind: "delivered_order", commission: "-100" })
      await recordFact(month, {
        kind: "prepared_food_compensation",
        food_credit: "400",
        funded_by: "mtogo",
      })

      expect(await finalize(new Date(eighth.getTime() - 1000))).toEqual([])
      expect(await storedMonth(month)).toBeUndefined()

      const started = Date.now()
      const [finalized] = await finalize(eighth)
      expect(finalized).toMatchObject({ outcome: "finalized", month })
      const record = await storedMonth(month)
      expect(record).toMatchObject({ status: "finalized" })
      expect(new Date(record.cut_off_at)).toEqual(eighth)
      // The actual finalization time, not the run's notion of now.
      expect(new Date(record.finalized_at).getTime()).toBeGreaterThanOrEqual(
        started,
      )
      expect({
        commission: exact(record.raw_commission),
        reversals: exact(record.raw_reversals),
        compensation: exact(record.raw_compensation),
        balance: exact(record.raw_balance),
        pool: exact(record.raw_pool),
        total_awarded: exact(record.raw_total_awarded),
        retained_remainder: exact(record.raw_retained_remainder),
      }).toEqual({
        commission: "1000",
        reversals: "100",
        compensation: "400",
        balance: "500",
        pool: "100",
        total_awarded: "99.99",
        retained_remainder: "0.01",
      })
      // 83.6 and 76 points (each times 1.25 for an early or late pickup):
      // 100 × 83.6 / 159.6 = 52.38… and 47.61…, rounded down.
      const awards = await storedAwards(month)
      expect(awards).toHaveLength(2)
      expect(awards).toEqual(
        expect.arrayContaining([
          {
            agent_id: rated.id,
            delivery_count: 1,
            points: expect.stringMatching(/^(83\.6|104\.5)$/),
            amount: "52.38",
          },
          {
            agent_id: other.id,
            delivery_count: 1,
            points: expect.stringMatching(/^(76|95)$/),
            amount: "47.61",
          },
        ]),
      )
      expect(exact(record.raw_all_points)).toMatch(/^(159\.6|199\.5)$/)
      expect(Number(exact(record.raw_dkk_per_point))).toBeCloseTo(
        100 / Number(exact(record.raw_all_points)),
        12,
      )
    })

    it("stores a DKK 0.00 award for every agent with points when the month has no pool", async () => {
      const month = copenhagenMonthOf(new Date())
      const agent = await agentFor()
      await handOver(agent)
      // DKK 4.56 commission against DKK 300 compensation: no pool.
      await recordFact(month, {
        kind: "prepared_food_compensation",
        food_credit: "300",
        funded_by: "mtogo",
      })
      await finalize(eighthAfter(month))
      const record = await storedMonth(month)
      expect({
        balance: exact(record.raw_balance),
        pool: exact(record.raw_pool),
        dkk_per_point: exact(record.raw_dkk_per_point),
        total_awarded: exact(record.raw_total_awarded),
      }).toEqual({
        balance: "-295.44",
        pool: null,
        dkk_per_point: null,
        total_awarded: "0",
      })
      expect(await storedAwards(month)).toEqual([
        {
          agent_id: agent.id,
          delivery_count: 1,
          points: expect.stringMatching(/^(76|95)$/),
          amount: "0",
        },
      ])
    })

    it("uses exactly the finance facts and Feedback recorded before the cut-off", async () => {
      const month = copenhagenMonthOf(new Date())
      const eighth = eighthAfter(month)
      const agent = await agentFor()
      const orderId = await handOver(agent)
      // Commission DKK 500.00 before the cut-off: pool 100.
      await recordFact(month, { kind: "delivered_order", commission: "495.44" })
      // The run starts at 00:00; five minutes later, before it reads them, a
      // late commission and the agent's 5-star Feedback are recorded.
      await atClock(new Date(eighth.getTime() + 5 * 60 * 1000), async () => {
        await recordFact(month, { kind: "delivered_order", commission: "5000" })
        await rate(orderId, agent, 5)
      })
      await finalize(eighth)
      const record = await storedMonth(month)
      expect(exact(record.raw_commission)).toBe("500")
      expect(exact(record.raw_pool)).toBe("100")
      expect(await storedAwards(month)).toEqual([
        expect.objectContaining({
          agent_id: agent.id,
          // No rating multiplier: the Feedback came after the cut-off.
          points: expect.stringMatching(/^(76|95)$/),
          amount: "100",
        }),
      ])
    })

    it("carries a negative balance as the next month's loss, catching up every due month oldest first from the first bonus month", async () => {
      const january = copenhagenMonthOf(new Date())
      const february = monthAfter(january)
      // January: 100 commission, 300 compensation. February: 1,000 and 300.
      await recordFact(january, { kind: "delivered_order", commission: "100" })
      await recordFact(january, {
        kind: "prepared_food_compensation",
        food_credit: "300",
        funded_by: "mtogo",
      })
      await recordFact(february, {
        kind: "delivered_order",
        commission: "1000",
      })
      await recordFact(february, {
        kind: "prepared_food_compensation",
        food_credit: "300",
        funded_by: "mtogo",
      })

      // A fresh environment's first run, after February's 8th: both months,
      // January first, because February needs January's Carried loss.
      const cutOff = eighthAfter(february)
      const finalized = await finalize(cutOff)
      expect(finalized.map(({ month, outcome }) => [month, outcome])).toEqual([
        [january, "finalized"],
        [february, "finalized"],
      ])
      expect(new Date(finalized[0].finalized_at).getTime()).toBeLessThanOrEqual(
        new Date(finalized[1].finalized_at).getTime(),
      )
      expect(new Date(finalized[1].cut_off_at)).toEqual(cutOff)
      expect(await fundingOf(january)).toEqual({
        commission: "100",
        compensation: "300",
        carried_loss_in: "0",
        balance: "-200",
        pool: null,
        carried_loss_out: "200",
      })
      expect(await fundingOf(february)).toEqual({
        commission: "1000",
        compensation: "300",
        carried_loss_in: "200",
        balance: "500",
        pool: "100",
        carried_loss_out: "0",
      })
      expect((await storedMonth(february)).evidence_warning).toBeNull()
    })

    it("starts from the earliest month with a finance fact and finalizes no earlier month", async () => {
      const empty = copenhagenMonthOf(new Date())
      const first = monthAfter(empty)
      await recordFact(first, { kind: "delivered_order", commission: "50" })
      expect(
        (await finalize(eighthAfter(first))).map(({ month }) => month),
      ).toEqual([first])
      expect(await storedMonth(empty)).toBeUndefined()
      expect((await fundingOf(first)).carried_loss_in).toBe("0")
    })

    it("counts a fact in its own month until that month is finalized, then in the next month not yet finalized", async () => {
      const january = copenhagenMonthOf(new Date())
      const february = monthAfter(january)
      const januaryCutOff = eighthAfter(january)
      await recordFact(january, {
        kind: "delivered_order",
        commission: "1000",
      })
      // A January compensation processed on 5 February reduces January.
      await atClock(new Date(januaryCutOff.getTime() - 3 * DAY), () =>
        recordFact(january, {
          kind: "prepared_food_compensation",
          food_credit: "100",
          funded_by: "mtogo",
        }),
      )
      await finalize(januaryCutOff)
      // One processed on 9 February reduces February instead.
      await atClock(new Date(januaryCutOff.getTime() + DAY), () =>
        recordFact(january, {
          kind: "prepared_food_compensation",
          food_credit: "40",
          funded_by: "mtogo",
        }),
      )
      await recordFact(february, {
        kind: "delivered_order",
        commission: "200",
      })
      await finalize(eighthAfter(february))
      expect(await fundingOf(january)).toMatchObject({
        commission: "1000",
        compensation: "100",
        balance: "900",
      })
      expect(await fundingOf(february)).toMatchObject({
        commission: "200",
        compensation: "40",
        carried_loss_in: "0",
        balance: "160",
        pool: "32",
      })
    })

    it("after missed runs, finalizes the remaining months oldest first from the stored month's Carried loss", async () => {
      const january = copenhagenMonthOf(new Date())
      const february = monthAfter(january)
      const march = monthAfter(february)
      await recordFact(january, {
        kind: "prepared_food_compensation",
        food_credit: "200",
        funded_by: "mtogo",
      })
      await recordFact(february, { kind: "delivered_order", commission: "50" })
      await recordFact(march, { kind: "delivered_order", commission: "1000" })
      await finalize(eighthAfter(january))
      // The server was down on February's and March's 8th; it restarts later.
      const restarted = await finalize(
        new Date(eighthAfter(march).getTime() + 2 * DAY),
      )
      expect(restarted.map(({ month, outcome }) => [month, outcome])).toEqual([
        [january, "already_finalized"],
        [february, "finalized"],
        [march, "finalized"],
      ])
      expect(await fundingOf(january)).toMatchObject({
        carried_loss_out: "200",
      })
      expect(await fundingOf(february)).toMatchObject({
        carried_loss_in: "200",
        balance: "-150",
        pool: null,
        carried_loss_out: "150",
      })
      expect(await fundingOf(march)).toMatchObject({
        carried_loss_in: "150",
        balance: "850",
        pool: "170",
        carried_loss_out: "0",
      })
    })

    it("finalizes a month with incomplete #52 evidence on schedule and stores the warning", async () => {
      const month = copenhagenMonthOf(new Date())
      await recordFact(month, { kind: "delivered_order", commission: "500" })
      const problem = (
        source_id: string,
        code: "missing_terms_evidence" | "missing_financial_basis",
      ) =>
        finance().recordProblem({
          source_kind: "order_delivered",
          source_id,
          restaurant_id: pizzeriaId,
          order_id: null,
          code,
          original_month: month,
          detected_at: new Date(),
        })
      await problem("finalization-unverifiable-1", "missing_terms_evidence")
      await problem("finalization-unverifiable-2", "missing_terms_evidence")
      // A problem whose source was recognized since no longer stands.
      await problem(`finalization-fact-${facts}`, "missing_financial_basis")
      // A generic problem later named specifically is counted once.
      await problem("finalization-unverifiable-1", "missing_financial_basis")
      // A handover finance never accounted for, as if recognition was lost.
      const now = new Date()
      await delivery().createIntendedDeliveries({
        order_id: "order_finalization_unrecognized",
        restaurant_id: pizzeriaId,
        restaurant_name: "Pizzeria",
        pickup_address: "Nørrebrogade 1",
        pickup_postal_code: "2200",
        destination_postal_code: "2200",
        order_reference: 990001,
        accepted_at: now,
        release_at: now,
        claim_deadline: now,
        terminal_outcome: "delivered",
        terminal_at: now,
      })

      const [finalized] = await finalize(eighthAfter(month))
      expect(finalized).toMatchObject({ outcome: "finalized", month })
      const record = await storedMonth(month)
      expect(exact(record.raw_pool)).toBe("100")
      expect(record.evidence_warning).toEqual({
        problems: [
          { code: "missing_terms_evidence", count: 2 },
          { code: "recognition_pending", count: 1 },
        ],
      })
    })

    it("leaves a month to the run that finalizes the month before it, so a concurrent run never skips a Carried loss", async () => {
      const january = copenhagenMonthOf(new Date())
      const february = monthAfter(january)
      const due = eighthAfter(february)
      await recordFact(february, {
        kind: "delivered_order",
        commission: "1000",
      })
      // January's first fact is recorded just after a run started at `due`:
      // that run saw only February, but February needs January's loss.
      await atClock(new Date(due.getTime() + 1000), () =>
        recordFact(january, {
          kind: "prepared_food_compensation",
          food_credit: "300",
          funded_by: "mtogo",
        }),
      )
      expect(await finalize(due)).toEqual([])
      expect(await storedMonth(february)).toBeUndefined()

      const next = await finalize(new Date(due.getTime() + DAY))
      expect(next.map(({ month }) => month)).toEqual([january, february])
      expect(await fundingOf(february)).toMatchObject({
        carried_loss_in: "300",
        balance: "700",
        pool: "140",
      })
    })

    it("leaves a month to a later run when the month before it was finalized after this run started", async () => {
      const january = copenhagenMonthOf(new Date())
      const february = monthAfter(january)
      const due = eighthAfter(february)
      await recordFact(february, { kind: "delivered_order", commission: "10" })
      // A later run already finalized January, with a cut-off after `due`.
      await bonus().finalizeMonth({
        month: january,
        cut_off_at: new Date(due.getTime() + DAY),
        commission: "0",
        reversals: "0",
        compensation: "0",
        carried_loss_in: "0",
        balance: "0",
        pool: null,
        all_points: "0",
        dkk_per_point: null,
        total_awarded: "0",
        retained_remainder: "0",
        carried_loss_out: "0",
        evidence_warning: null,
        awards: [],
      })
      expect(
        (await finalize(due)).map(({ month, outcome }) => [month, outcome]),
      ).toEqual([[january, "already_finalized"]])
      expect(await storedMonth(february)).toBeUndefined()
    })

    it("returns the same single result for repeated, concurrent and later runs, whatever was recorded since", async () => {
      const month = copenhagenMonthOf(new Date())
      const eighth = eighthAfter(month)
      const agent = await agentFor()
      await handOver(agent)
      await recordFact(month, { kind: "delivered_order", commission: "495.44" })

      const concurrent = await Promise.all([finalize(eighth), finalize(eighth)])
      const ids = concurrent.map(([result]) => result.id)
      expect(new Set(ids).size).toBe(1)
      expect(concurrent.map(([result]) => result.outcome).sort()).toEqual([
        "already_finalized",
        "finalized",
      ])
      const before = await storedAwards(month)

      // New facts and work after finalization, then later runs, as after a
      // restart: the stored month and awards stay as they were.
      await recordFact(month, { kind: "delivered_order", commission: "1000" })
      await handOver(await agentFor())
      for (const later of [eighth, new Date(eighth.getTime() + 86400000 * 10)])
        expect(await finalize(later)).toEqual([
          expect.objectContaining({ outcome: "already_finalized", id: ids[0] }),
        ])
      expect(await bonus().listBonusMonths({})).toHaveLength(1)
      expect(exact((await storedMonth(month)).raw_pool)).toBe("100")
      expect(await storedAwards(month)).toEqual(before)

      // Not even a direct database write changes or removes them.
      for (const table of ["bonus_month", "bonus_award", "bonus_delivery"]) {
        await expect(
          dbConnection.raw(`update "${table}" set deleted_at = now()`),
        ).rejects.toThrow(/bonus_month_finalized/)
        await expect(
          dbConnection.raw(`delete from "${table}"`),
        ).rejects.toThrow(/bonus_month_finalized/)
      }
      expect(await storedAwards(month)).toEqual(before)
    })

    describe("GET /partner/delivery-agent/bonus finalized months", () => {
      /** The agent's Bonus read with the `agent_bonus` flag on, at `at`; signed out without one. */
      const readBonus = (agent: Agent | null, at: Date) =>
        atClock(at, async () => {
          const flags = getContainer().resolve<FlagRouter>(
            ContainerRegistrationKeys.FEATURE_FLAG_ROUTER,
          )
          flags.setFlag("agent_bonus", true)
          try {
            // Signed at the clock's time, so the token is valid then.
            return await api.get("/partner/delivery-agent/bonus", {
              headers: agent ? { authorization: tokenFor(agent.id) } : {},
              validateStatus: () => true,
            })
          } finally {
            flags.setFlag("agent_bonus", false)
          }
        })

      it("shows a finalized award without approximation and each delivery's amount from the stored rate, unchanged by later Feedback and funding", async () => {
        const month = copenhagenMonthOf(new Date())
        const eighth = eighthAfter(month)
        const rated = await agentFor()
        const other = await agentFor()
        await rate(await handOver(rated), rated, 5)
        const otherOrder = await handOver(other)
        // Commission DKK 500.00: pool 100, shared 52.38 and 47.61.
        await recordFact(month, {
          kind: "delivered_order",
          commission: "490.88",
        })
        await finalize(eighth)
        // After the cut-off: a 5-star rating and more commission for the
        // finalized month. Neither changes what was decided.
        await atClock(new Date(eighth.getTime() + 5 * 60 * 1000), async () => {
          await rate(otherOrder, other, 5)
          await recordFact(month, {
            kind: "delivered_order",
            commission: "5000",
          })
        })
        // Nor does a delivery handed over in the finalized month after its
        // cut-off: the explanation is the one stored, matching the award's
        // count, where scoring live facts would show two deliveries.
        await handOver(other)

        const later = new Date(eighth.getTime() + 60 * 60 * 1000)
        const response = await readBonus(other, later)
        expect(response.status).toBe(200)
        // The current month is still provisional and separate.
        expect(response.data).toMatchObject({
          month: monthAfter(month),
          status: "provisional",
        })
        expect(response.data.finalized).toEqual([
          {
            month,
            status: "finalized",
            finalized_at: expect.any(String),
            pool: "funded",
            award: {
              amount: "47.61",
              points: expect.stringMatching(/^(76|95)$/),
              delivery_count: 1,
            },
            deliveries: [
              expect.objectContaining({
                calculation: expect.objectContaining({
                  food_value: "76",
                  rating_bonus: false,
                }),
                amount: "47.61",
              }),
            ],
          },
        ])
        // The rating recorded after the cut-off changed neither the stored
        // points nor their explanation.
        const [{ award, deliveries }] = response.data.finalized
        expect(deliveries[0].calculation.points).toBe(award.points)
        expect((await readBonus(rated, later)).data.finalized[0]).toMatchObject(
          {
            award: { amount: "52.38" },
            deliveries: [
              expect.objectContaining({
                calculation: expect.objectContaining({ rating_bonus: true }),
                amount: "52.38",
              }),
            ],
          },
        )
        expect(JSON.stringify(response.data)).not.toMatch(
          /commission|compensation|balance|all_points|dkk_per_point|agent_id|agent_rating|customer/,
        )
      })

      it("shows last month as provisional, with the agent's own estimate, until it is finalized on the 8th", async () => {
        const month = copenhagenMonthOf(new Date())
        const eighth = eighthAfter(month)
        const agent = await agentFor()
        const other = await agentFor()
        await handOver(agent)
        await handOver(other)
        // Commission DKK 500.00: pool 100, shared 50 and 50.
        await recordFact(month, {
          kind: "delivered_order",
          commission: "490.88",
        })

        // 23:00 on the 7th: last month is not finalized yet.
        const before = await readBonus(
          agent,
          new Date(eighth.getTime() - 60 * 60 * 1000),
        )
        expect(before.status).toBe(200)
        expect(before.data).toMatchObject({
          month: monthAfter(month),
          status: "provisional",
          finalized: [],
        })
        expect(before.data.earlier_provisional).toEqual([
          {
            month,
            calculated_at: expect.any(String),
            status: "provisional",
            pool: "funded",
            estimate: { amount: "50", delivery_count: 1 },
            deliveries: [
              expect.objectContaining({
                calculation: expect.objectContaining({ food_value: "76" }),
                amount: "50",
              }),
            ],
          },
        ])
        // Only the agent's own figures leave the API.
        expect(JSON.stringify(before.data)).not.toMatch(
          new RegExp(`${other.id}|commission|all_points`),
        )

        await finalize(eighth)
        const after = await readBonus(
          agent,
          new Date(eighth.getTime() + 60 * 60 * 1000),
        )
        expect(after.data.earlier_provisional).toEqual([])
        expect(after.data.finalized).toEqual([
          expect.objectContaining({
            month,
            award: expect.objectContaining({ amount: "50" }),
          }),
        ])
      })

      it("totals only the signed-in agent's final awards earned this year, showing a month without a pool and a DKK 0.00 award with their points", async () => {
        const agent = await agentFor()
        const other = await agentFor()
        /** A finalized month stored as finalization would, with its awards. */
        const store = (
          month: string,
          pool: string | null,
          awards: [Agent, string, string][],
        ) =>
          bonus().finalizeMonth({
            month,
            cut_off_at: new Date("2026-01-01T00:00:00Z"),
            commission: "0",
            reversals: "0",
            compensation: "0",
            carried_loss_in: "0",
            balance: "0",
            pool,
            all_points: "1000",
            dkk_per_point: pool === null ? null : String(Number(pool) / 1000),
            total_awarded: "0",
            retained_remainder: "0",
            carried_loss_out: "0",
            evidence_warning: null,
            awards: awards.map(([{ id }, points, amount]) => ({
              agent_id: id,
              points,
              amount,
              deliveries: [counted(points)],
            })),
          })
        await store("2025-12", "100", [
          [agent, "200", "20"],
          [other, "800", "80"],
        ])
        await store("2026-01", null, [[agent, "76", "0"]])
        // A share below one øre.
        await store("2026-02", "0.01", [
          [agent, "1", "0"],
          [other, "999", "0"],
        ])
        await store("2026-03", "100", [
          [agent, "123.4", "12.34"],
          [other, "876.6", "87.66"],
        ])
        await store("2026-04", "100", [[other, "1000", "100"]])

        const response = await readBonus(agent, copenhagenMidnight(2026, 6, 15))
        expect(response.status).toBe(200)
        expect(response.data).toMatchObject({
          month: "2026-06",
          status: "provisional",
          // Only 2026 months; the provisional June never counts.
          final_total: { year: 2026, amount: "12.34" },
        })
        expect(
          response.data.finalized.map(
            ({ month, pool, award }: Record<string, unknown>) => ({
              month,
              pool,
              award,
            }),
          ),
        ).toEqual([
          {
            month: "2026-03",
            pool: "funded",
            award: { amount: "12.34", points: "123.4", delivery_count: 1 },
          },
          {
            month: "2026-02",
            pool: "funded",
            award: { amount: "0", points: "1", delivery_count: 1 },
          },
          {
            month: "2026-01",
            pool: "none",
            award: { amount: "0", points: "76", delivery_count: 1 },
          },
          {
            month: "2025-12",
            pool: "funded",
            award: { amount: "20", points: "200", delivery_count: 1 },
          },
        ])
        expect(
          (await readBonus(other, copenhagenMidnight(2026, 6, 15))).data
            .final_total,
        ).toEqual({ year: 2026, amount: "187.66" })
      })

      it("explains a finalized month without a pool by its points, with no amount for any delivery", async () => {
        const month = copenhagenMonthOf(new Date())
        const eighth = eighthAfter(month)
        const agent = await agentFor()
        await handOver(agent)
        // DKK 4.56 commission against DKK 300 compensation: no pool.
        await recordFact(month, {
          kind: "prepared_food_compensation",
          food_credit: "300",
          funded_by: "mtogo",
        })
        await finalize(eighth)
        const response = await readBonus(
          agent,
          new Date(eighth.getTime() + 60 * 60 * 1000),
        )
        const [finalized] = response.data.finalized
        expect(finalized).toMatchObject({
          month,
          pool: "none",
          award: { amount: "0", delivery_count: 1 },
          deliveries: [expect.objectContaining({ amount: null })],
        })
        expect(finalized.deliveries[0].calculation.points).toBe(
          finalized.award.points,
        )
      })

      it("explains a month finalized before its deliveries were stored from the Feedback recorded before its cut-off", async () => {
        const month = copenhagenMonthOf(new Date())
        const eighth = eighthAfter(month)
        const agent = await agentFor()
        await rate(await handOver(agent), agent, 5)
        // Stored as #240's first release did: the award, without deliveries.
        await bonus().finalizeMonth({
          month,
          cut_off_at: eighth,
          commission: "0",
          reversals: "0",
          compensation: "0",
          carried_loss_in: "0",
          balance: "0",
          pool: "100",
          all_points: "83.6",
          dkk_per_point: "1",
          total_awarded: "83.6",
          retained_remainder: "16.4",
          carried_loss_out: "0",
          evidence_warning: null,
          awards: [],
        })
        await dbConnection.raw(
          `insert into "bonus_award" ("id", "month", "agent_id", "points", "raw_points", "delivery_count", "amount", "raw_amount") values ('baward_legacy', ?, ?, 83.6, '{"value":"83.6","precision":20}', 1, 83.6, '{"value":"83.6","precision":20}')`,
          [month, agent.id],
        )
        const response = await readBonus(
          agent,
          new Date(eighth.getTime() + 60 * 60 * 1000),
        )
        expect(response.status).toBe(200)
        const [finalized] = response.data.finalized
        expect(finalized.award).toEqual({
          amount: "83.6",
          points: "83.6",
          delivery_count: 1,
        })
        // Scored again from live facts, priced at the stored DKK 1 per point.
        expect(finalized.deliveries).toEqual([
          expect.objectContaining({
            calculation: expect.objectContaining({
              food_value: "76",
              rating_bonus: true,
            }),
          }),
        ])
        expect(finalized.deliveries[0].amount).toBe(
          finalized.deliveries[0].calculation.points,
        )
      })

      it("keeps the award of an agent whose access ended, which they can no longer read", async () => {
        const month = copenhagenMonthOf(new Date())
        const eighth = eighthAfter(month)
        const agent = await agentFor()
        await handOver(agent)
        await recordFact(month, {
          kind: "delivered_order",
          commission: "495.44",
        })
        await delivery().updateDeliveryAgents({
          id: agent.id,
          status: "revoked",
        })
        await finalize(eighth)
        expect(await storedAwards(month)).toEqual([
          expect.objectContaining({ agent_id: agent.id, amount: "100" }),
        ])
        const later = new Date(eighth.getTime() + 60 * 60 * 1000)
        expect((await readBonus(agent, later)).status).toBe(403)
        expect((await readBonus(null, later)).status).toBe(401)
      })
    })

    it("returns the month another worker stored when finalizations race without the lock, and stores nothing that fails", async () => {
      const month = copenhagenMonthOf(new Date())
      const finalization = {
        month,
        cut_off_at: eighthAfter(month),
        commission: "0",
        reversals: "0",
        compensation: "0",
        carried_loss_in: "0",
        balance: "0",
        pool: null,
        all_points: "1",
        dkk_per_point: null,
        total_awarded: "0",
        retained_remainder: "0",
        carried_loss_out: "0",
        evidence_warning: null,
        awards: [
          {
            agent_id: "agent_a",
            points: "1",
            amount: "-1",
            deliveries: [counted("1")],
          },
        ],
      }
      // A negative award breaks a database check: nothing is stored.
      await expect(bonus().finalizeMonth(finalization)).rejects.toThrow(
        /bonus_award_amount_non_negative/,
      )
      expect(await storedMonth(month)).toBeUndefined()

      const valid = {
        ...finalization,
        awards: [{ ...finalization.awards[0], amount: "0" }],
      }
      const results = await Promise.all([
        bonus().finalizeMonth(valid),
        bonus().finalizeMonth(valid),
      ])
      expect(new Set(results.map((result) => result.month.id)).size).toBe(1)
      expect(results.map(({ outcome }) => outcome).sort()).toEqual([
        "already_finalized",
        "finalized",
      ])
      await expect(
        bonus().updateBonusMonths({ id: results[0].month.id, pool: 1 }),
      ).rejects.toMatchObject({ code: "bonus_month_finalized" })
    })
  },
})
