import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import type { SettingsTypes } from "@medusajs/framework/types"
import syncAgentBonusNavigation from "../../src/jobs/sync-agent-bonus-navigation"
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

/** The month every test works in, a fixed month already over. */
const MONTH = "2026-03"
/** 12:00 Copenhagen time on Tuesday 10 March 2026: no early or late hour. */
const DURING_MONTH = new Date("2026-03-10T11:00:00.000Z")

/** Fakes only the clock, so the database driver's timers keep running. */
const fakeClockAt = (now: Date, { isAdvancing = true } = {}) =>
  jest.useFakeTimers({
    now,
    // An advancing clock lets each journey's steps follow one another in time.
    advanceTimers: isAdvancing,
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

/** Runs `run` with the clock stopped at `now`, then resumes where it was. */
const atClock = async <T>(now: Date, run: () => Promise<T>) => {
  const resumeAt = new Date(Date.now())
  fakeClockAt(now, { isAdvancing: false })
  try {
    return await run()
  } finally {
    fakeClockAt(resumeAt)
  }
}

medusaIntegrationTestRunner({
  dbName: "medusa_ci_admin_agent_bonuses_http",
  env: { JWT_SECRET: "ci-only-admin-agent-bonuses", REDIS_URL: "" },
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
    let operatorId: string
    beforeEach(() => fakeClockAt(DURING_MONTH))
    afterEach(() => jest.useRealTimers())
    beforeEach(async () => {
      ;({ pizzeriaId } = harness.seeded())
      ;[{ id: operatorId }] = await getContainer()
        .resolve(Modules.USER)
        .listUsers({ email: "operator@example.test" })
      staff = (
        await signInAsStaffOf(pizzeriaId, "admin-bonus-staff@example.test")
      ).headers
    })

    const flags = () =>
      getContainer().resolve<FlagRouter>(
        ContainerRegistrationKeys.FEATURE_FLAG_ROUTER,
      )
    const setFlag = (value: boolean) => flags().setFlag("agent_bonus", value)
    afterEach(() => setFlag(false))

    const delivery = () =>
      getContainer().resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const bonus = () =>
      getContainer().resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
    const finance = () =>
      getContainer().resolve<RestaurantFinanceModuleService>(
        RESTAURANT_FINANCE_MODULE,
      )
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
    const agentFor = async (name = `Bonus agent ${agents + 1}`) => {
      agents += 1
      const agent = await delivery().createDeliveryAgents({
        name,
        email: `admin-bonus-agent-${agents}@example.test`,
        status: "authorized",
        invited_by: "operator",
      })
      await delivery().createDeliveryAgentAreas([
        { agent_id: agent.id, postal_code: "2200" },
      ])
      return {
        id: agent.id,
        name,
        headers: { authorization: tokenFor(agent.id, "delivery_agent") },
      }
    }
    type Agent = Awaited<ReturnType<typeof agentFor>>
    let requests = 0
    const post = (path: string, headers: Record<string, string>) =>
      api.post(
        path,
        { request_id: `admin-bonus-${++requests}` },
        { headers, validateStatus: () => true },
      )
    /**
     * A delivered Order handed over by the agent at midday: DKK 76 food value.
     */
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
          delivered_at: DURING_MONTH,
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
          source_id: `admin-bonus-fact-${++facts}`,
          restaurant_id: pizzeriaId,
          order_id: null,
          outcome: "delivered",
          occurred_at: DURING_MONTH,
          original_month,
          posted_at: DURING_MONTH,
          posting_month: original_month,
          terms_version: "common_mvp_v1",
          currency_code: "dkk",
          evidence: {},
          payload_digest: `admin-bonus-fact-${facts}`,
        },
        entry: {
          food_credit: "0",
          commission: "0",
          funded_by: "customer",
          ...entry,
        },
      })
    const finalize = (now: Date) =>
      finalizeAgentBonusesWorkflow(getContainer()).run({ input: { now } })
    /** 00:00 Copenhagen time on the 8th of the month after `month`. */
    const eighthAfter = (month: string) => {
      const next = copenhagenParts(copenhagenMonthPeriod(month).ends_at)
      return copenhagenMidnight(next.year, next.month, 8)
    }
    const monthAfter = (month: string) =>
      copenhagenMonthOf(copenhagenMonthPeriod(month).ends_at)
    /** The operator's headers, signed at the current (possibly faked) clock. */
    const operator = () => ({ authorization: tokenFor(operatorId, "user") })
    const get = (path: string, headers: Record<string, string> = operator()) =>
      api.get(path, { headers, validateStatus: () => true })
    /** A stored bigNumber's exact decimal string. */
    const exact = (raw: Record<string, unknown> | null | undefined) =>
      (raw?.value as string | undefined) ?? null

    it("shows a finalized month's stored evidence and each agent's award to operators, with the following month provisional", async () => {
      const month = MONTH
      const eighth = eighthAfter(month)
      const rated = await agentFor(
        "Agent with a very long name that keeps going Østerbrogade-Nørrebro",
      )
      const other = await agentFor()
      await rate(await handOver(rated), rated, 5)
      await handOver(other)
      // Commission DKK 1,000, a DKK 100 reversal and DKK 400 MTOGO-funded
      // compensation: balance 500, pool 100, shared 52.38 and 47.61.
      await recordFact(month, { kind: "delivered_order", commission: "990.88" })
      await recordFact(month, { kind: "delivered_order", commission: "-100" })
      await recordFact(month, {
        kind: "prepared_food_compensation",
        food_credit: "400",
        funded_by: "mtogo",
      })
      await finalize(eighth)
      const [stored] = await bonus().listBonusMonths({ month })
      const storedAwards = await bonus().listBonusAwards({ month })
      setFlag(true)

      const later = new Date(eighth.getTime() + 3600000)
      const { months, detail } = await atClock(later, async () => ({
        months: await get("/admin/agent-bonuses"),
        detail: await get(`/admin/agent-bonuses/${month}`),
      }))

      expect(months.status).toBe(200)
      expect(months.data).toMatchObject({
        timezone: "Europe/Copenhagen",
        currency_code: "dkk",
        count: 2,
      })
      const [provisional, finalized] = months.data.months
      expect(provisional).toMatchObject({
        month: monthAfter(month),
        status: "provisional",
        finalized_at: null,
        cut_off_at: null,
        calculated_at: later.toISOString(),
        // January's facts all counted in the finalized month.
        commission: "0",
        balance: "0",
        pool: null,
        carried_loss_in: "0",
      })
      // Every figure matches the stored finalization record.
      expect(finalized).toEqual({
        month,
        status: "finalized",
        cut_off_at: new Date(stored.cut_off_at).toISOString(),
        finalized_at: new Date(stored.finalized_at).toISOString(),
        calculated_at: null,
        commission: exact(stored.raw_commission),
        reversals: exact(stored.raw_reversals),
        compensation: exact(stored.raw_compensation),
        carried_loss_in: exact(stored.raw_carried_loss_in),
        balance: exact(stored.raw_balance),
        pool: exact(stored.raw_pool),
        all_points: exact(stored.raw_all_points),
        total_awarded: exact(stored.raw_total_awarded),
        retained_remainder: exact(stored.raw_retained_remainder),
        carried_loss_out: exact(stored.raw_carried_loss_out),
        evidence_warning: stored.evidence_warning,
      })
      expect(finalized).toMatchObject({
        commission: "1000",
        reversals: "100",
        compensation: "400",
        balance: "500",
        pool: "100",
        total_awarded: "99.99",
        retained_remainder: "0.01",
        carried_loss_out: "0",
      })

      // Reading changes nothing stored.
      expect(await bonus().listBonusMonths({ month })).toEqual([stored])
      expect(await bonus().listBonusAwards({ month })).toEqual(storedAwards)

      expect(detail.status).toBe(200)
      expect(detail.data.month).toEqual(finalized)
      expect(detail.data.agents).toEqual([
        {
          agent: { id: rated.id, name: rated.name },
          delivery_count: 1,
          points: "83.6",
          amount: "52.38",
        },
        {
          agent: { id: other.id, name: other.name },
          delivery_count: 1,
          points: "76",
          amount: "47.61",
        },
      ])
      // No payroll, payout or profitability figure.
      expect(JSON.stringify([months.data, detail.data])).not.toMatch(
        /salary|payroll|payout|profit/i,
      )
    })

    it("shows the provisional month with the same calculation as the agent's estimate", async () => {
      const month = MONTH
      const rated = await agentFor()
      const other = await agentFor()
      await rate(await handOver(rated), rated, 5)
      await handOver(other)
      // Commission DKK 500.00: pool 100.
      await recordFact(month, { kind: "delivered_order", commission: "490.88" })
      setFlag(true)

      const [months, detail, estimate] = await Promise.all([
        get("/admin/agent-bonuses"),
        get(`/admin/agent-bonuses/${month}`),
        get("/partner/delivery-agent/bonus", rated.headers),
      ])

      expect(months.status).toBe(200)
      // Calculated when read, so only the calculation time differs.
      const { calculated_at, ...listed } = months.data.months[0]
      expect(months.data.months).toHaveLength(1)
      expect(new Date(calculated_at).toISOString()).toBe(calculated_at)
      expect(detail.data.month).toMatchObject(listed)
      expect(detail.data.month).toMatchObject({
        month,
        status: "provisional",
        finalized_at: null,
        commission: "500",
        reversals: "0",
        compensation: "0",
        carried_loss_in: "0",
        balance: "500",
        pool: "100",
        total_awarded: "99.99",
        retained_remainder: "0.01",
        carried_loss_out: "0",
      })
      const byAgent = new Map(
        detail.data.agents.map(
          (row: { agent: { id: string } }) => [row.agent.id, row] as const,
        ),
      )
      expect(byAgent.get(rated.id)).toMatchObject({
        delivery_count: estimate.data.estimate.delivery_count,
        amount: estimate.data.estimate.amount,
      })
      expect(byAgent.get(other.id)).toMatchObject({
        delivery_count: 1,
        amount: "47.61",
      })
    })

    it("gives simultaneous readers of a provisional month the figures a read alone gives, and keeps no result after it is calculated", async () => {
      const month = MONTH
      const rated = await agentFor()
      const other = await agentFor()
      await rate(await handOver(rated), rated, 5)
      await handOver(other)
      // Commission DKK 500.00: pool 100.
      await recordFact(month, { kind: "delivered_order", commission: "490.88" })
      setFlag(true)
      const withoutTime = ({
        calculated_at,
        ...figures
      }: Record<string, unknown>) => figures

      // Twenty simultaneous journeys share the month's calculation (#243).
      const journeys = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          Promise.all([
            get("/admin/agent-bonuses"),
            get(`/admin/agent-bonuses/${month}`),
            get(
              "/partner/delivery-agent/bonus",
              (index % 2 ? other : rated).headers,
            ),
          ]),
        ),
      )
      const alone = await Promise.all([
        get("/admin/agent-bonuses"),
        get(`/admin/agent-bonuses/${month}`),
        get("/partner/delivery-agent/bonus", rated.headers),
        get("/partner/delivery-agent/bonus", other.headers),
      ])

      for (const [index, [list, detail, estimate]] of journeys.entries()) {
        expect([list.status, detail.status, estimate.status]).toEqual([
          200, 200, 200,
        ])
        expect(withoutTime(list.data.months[0])).toEqual(
          withoutTime(alone[0].data.months[0]),
        )
        expect({
          ...detail.data,
          month: withoutTime(detail.data.month),
        }).toEqual({
          ...alone[1].data,
          month: withoutTime(alone[1].data.month),
        })
        expect(withoutTime(estimate.data)).toEqual(
          withoutTime(alone[index % 2 ? 3 : 2].data),
        )
      }
      expect(alone[1].data.month).toMatchObject({ pool: "100" })

      // A fact recorded after those reads counts in the next one at once.
      await recordFact(month, { kind: "delivered_order", commission: "500" })
      expect(
        (await get(`/admin/agent-bonuses/${month}`)).data.month,
      ).toMatchObject({ commission: "1000", pool: "200" })
    })

    it("shows every month from the first bonus month as provisional before any is finalized, agents with equal points by name", async () => {
      const month = MONTH
      const previous = "2026-02"
      const zeta = await agentFor("Zeta agent")
      const alpha = await agentFor("Alpha agent")
      await handOver(zeta)
      await handOver(alpha)
      // A fact from last month makes it the first bonus month.
      await recordFact(previous, { kind: "delivered_order", commission: "50" })
      setFlag(true)

      const months = await get("/admin/agent-bonuses")
      expect(
        months.data.months.map(
          (row: { month: string; status: string }) =>
            `${row.month} ${row.status}`,
        ),
      ).toEqual([`${month} provisional`, `${previous} provisional`])
      // Last month is not finalized, so it carries nothing here yet.
      expect(months.data.months[0]).toMatchObject({ carried_loss_in: "0" })

      const detail = await get(`/admin/agent-bonuses/${month}`)
      expect(
        detail.data.agents.map(
          (row: { agent: { name: string } }) => row.agent.name,
        ),
      ).toEqual(["Alpha agent", "Zeta agent"])
    })

    it("shows a finalized month without a pool with its Carried loss and each agent's DKK 0.00 award", async () => {
      const month = MONTH
      const agent = await agentFor()
      await handOver(agent)
      // DKK 4.56 commission against DKK 300 compensation: no pool, and a
      // DKK 295.44 Carried loss.
      await recordFact(month, {
        kind: "prepared_food_compensation",
        food_credit: "300",
        funded_by: "mtogo",
      })
      const eighth = eighthAfter(month)
      await finalize(eighth)
      setFlag(true)

      const detail = await atClock(new Date(eighth.getTime() + 3600000), () =>
        get(`/admin/agent-bonuses/${month}`),
      )
      expect(detail.data.month).toMatchObject({
        status: "finalized",
        pool: null,
        balance: "-295.44",
        total_awarded: "0",
        carried_loss_out: "295.44",
      })
      expect(detail.data.agents).toEqual([
        {
          agent: { id: agent.id, name: agent.name },
          delivery_count: 1,
          points: expect.any(String),
          amount: "0",
        },
      ])
    })

    it("shows a provisional month without a pool and no amounts while funding is not positive", async () => {
      const month = MONTH
      const agent = await agentFor()
      await handOver(agent)
      await recordFact(month, {
        kind: "prepared_food_compensation",
        food_credit: "300",
        funded_by: "mtogo",
      })
      setFlag(true)

      const detail = await get(`/admin/agent-bonuses/${month}`)
      expect(detail.data.month).toMatchObject({
        status: "provisional",
        pool: null,
        total_awarded: "0",
        retained_remainder: "0",
      })
      expect(detail.data.agents).toEqual([
        {
          agent: { id: agent.id, name: agent.name },
          delivery_count: 1,
          points: expect.any(String),
          amount: null,
        },
      ])
    })

    it("answers 404 for a month that is neither finalized nor provisional, and 400 for a malformed month", async () => {
      setFlag(true)
      const missing = await get("/admin/agent-bonuses/2020-01")
      expect(missing.status).toBe(404)
      expect(missing.data.code).toBe("agent_bonus_month_not_found")
      const invalid = await get("/admin/agent-bonuses/not-a-month")
      expect(invalid.status).toBe(400)
      expect(invalid.data.code).toBe("agent_bonus_month_invalid")
    })

    it("refuses signed-out callers and Delivery agents, and offers no write", async () => {
      const agent = await agentFor()
      setFlag(true)
      const month = MONTH
      for (const path of [
        "/admin/agent-bonuses",
        `/admin/agent-bonuses/${month}`,
      ]) {
        expect((await get(path, {})).status).toBe(401)
        expect((await get(path, agent.headers)).status).toBe(401)
      }
      for (const path of [
        "/admin/agent-bonuses",
        `/admin/agent-bonuses/${month}`,
        `/admin/agent-bonuses/${month}/finalize`,
      ]) {
        const config = { headers: operator(), validateStatus: () => true }
        expect((await api.post(path, {}, config)).status).toBe(404)
        expect((await api.delete(path, config)).status).toBe(404)
      }
      expect(await bonus().listBonusMonths({})).toEqual([])
    })

    // Medusa authenticates every /admin route first, as for Earnings, so a
    // signed-out caller is refused with 401 whatever the flag.
    it("answers 404 on both routes to operators while the flag is off", async () => {
      const month = MONTH
      await recordFact(month, { kind: "delivered_order", commission: "100" })
      setFlag(false)
      for (const path of [
        "/admin/agent-bonuses",
        `/admin/agent-bonuses/${month}`,
      ]) {
        const response = await get(path)
        expect(response.status).toBe(404)
        expect(JSON.stringify(response.data)).not.toMatch(/commission/)
      }
    })

    it("pages months newest first, provisional months before finalized ones", async () => {
      const month = MONTH
      await recordFact(month, { kind: "delivered_order", commission: "100" })
      await finalize(eighthAfter(month))
      setFlag(true)
      const after = monthAfter(month)
      type Page = { status: number; data: any }
      const page = (query: string): Promise<Page> =>
        atClock(new Date(eighthAfter(after).getTime() - 3600000), () =>
          get(`/admin/agent-bonuses?${query}`),
        )
      // The 1st to the 7th: last month is still provisional, as is this one.
      const all = await page("limit=12")
      expect(
        all.data.months.map(
          (row: { month: string; status: string }) =>
            `${row.month} ${row.status}`,
        ),
      ).toEqual([
        `${monthAfter(after)} provisional`,
        `${after} provisional`,
        `${month} finalized`,
      ])
      expect(all.data.count).toBe(3)
      const second = await page("limit=1&offset=1")
      expect(
        second.data.months.map((row: { month: string }) => row.month),
      ).toEqual([after])
      // A page of provisional months only still counts the finalized ones.
      const first = await page("limit=1")
      expect(
        first.data.months.map((row: { month: string }) => row.month),
      ).toEqual([monthAfter(after)])
      expect(first.data.count).toBe(3)
      const third = await page("limit=1&offset=2")
      expect(
        third.data.months.map((row: { month: string }) => row.month),
      ).toEqual([month])
    })

    it("sorts months and filters them by status, and names each month's neighbours", async () => {
      const month = MONTH
      await recordFact(month, { kind: "delivered_order", commission: "100" })
      await finalize(eighthAfter(month))
      setFlag(true)
      const after = monthAfter(month)
      const current = monthAfter(after)
      // The 1st to the 7th: last month is still provisional, as is this one.
      const at = new Date(eighthAfter(after).getTime() - 3600000)
      const read = (path: string): Promise<{ status: number; data: any }> =>
        atClock(at, () => get(path))
      const monthsOf = (response: { data: any }) =>
        response.data.months.map((row: { month: string }) => row.month)

      const oldest = await read("/admin/agent-bonuses?order=month")
      expect(monthsOf(oldest)).toEqual([month, after, current])
      const finalized = await read("/admin/agent-bonuses?status=finalized")
      expect(monthsOf(finalized)).toEqual([month])
      expect(finalized.data.count).toBe(1)
      const open = await read(
        "/admin/agent-bonuses?status=provisional&limit=1&offset=1",
      )
      expect(monthsOf(open)).toEqual([after])
      expect(open.data.count).toBe(2)
      // Finalized on its 8th, so not late.
      const late = await read("/admin/agent-bonuses?status=finalized_late")
      expect(late.data).toMatchObject({ months: [], count: 0 })
      // Only the finalized month has a pool (DKK 104.56 commission).
      const byPool = await read("/admin/agent-bonuses?order=-pool")
      expect(monthsOf(byPool)[0]).toBe(month)

      const neighbours = async (shown: string) => {
        const { data } = await read(`/admin/agent-bonuses/${shown}`)
        return [data.previous_month, data.next_month]
      }
      expect(await neighbours(month)).toEqual([null, after])
      expect(await neighbours(after)).toEqual([month, current])
      expect(await neighbours(current)).toEqual([after, null])
    })

    it("searches, sorts, filters and pages a month's agents, counting the matches", async () => {
      const month = MONTH
      const busy = await agentFor("Morten Busy")
      const daniel = await agentFor("Daniel Halawi")
      const ida = await agentFor("Ida Holm")
      for (let index = 0; index < 3; index += 1) await handOver(busy)
      await handOver(daniel)
      await rate(await handOver(ida), ida, 5)
      // With five handovers' DKK 4.56 each, commission DKK 500.00: pool 100.
      await recordFact(month, { kind: "delivered_order", commission: "477.2" })
      setFlag(true)
      const read = (query: string) =>
        get(`/admin/agent-bonuses/${month}?${query}`)
      const namesOf = (response: { data: any }) =>
        response.data.agents.map(
          (row: { agent: { name: string } }) => row.agent.name,
        )

      const all = await read("")
      expect(namesOf(all)).toEqual([busy.name, ida.name, daniel.name])
      expect(all.data).toMatchObject({ count: 3, limit: 20, offset: 0 })
      // Every agent counts in the month's figures whatever is shown.
      const searched = await read("q=HOLM")
      expect(namesOf(searched)).toEqual([ida.name])
      expect(searched.data.count).toBe(1)
      // Calculated when read, so only the calculation time differs.
      const { calculated_at: _calculated, ...figures } = all.data.month
      expect(searched.data.month).toMatchObject(figures)
      expect(namesOf(await read("order=name"))).toEqual([
        daniel.name,
        ida.name,
        busy.name,
      ])
      expect(namesOf(await read("order=-delivery_count"))[0]).toBe(busy.name)
      expect(namesOf(await read("min_deliveries=2"))).toEqual([busy.name])
      expect((await read("earned=none")).data).toMatchObject({
        agents: [],
        count: 0,
      })
      const second = await read("limit=1&offset=1")
      expect(namesOf(second)).toEqual([ida.name])
      expect(second.data.count).toBe(3)
    })

    it.each`
      path                                          | status | reason
      ${"/admin/agent-bonuses?order=-pool"}         | ${200} | ${"EP: a sortable column"}
      ${"/admin/agent-bonuses?order=balance"}       | ${400} | ${"EP: a column that does not sort"}
      ${"/admin/agent-bonuses?status=late"}         | ${400} | ${"EP: an unknown status"}
      ${`/admin/agent-bonuses/${MONTH}?limit=1000`} | ${200} | ${"BVA: agents limit upper bound"}
      ${`/admin/agent-bonuses/${MONTH}?limit=1001`} | ${400} | ${"BVA: just above the agents limit upper bound"}
      ${`/admin/agent-bonuses/${MONTH}?earned=x`}   | ${400} | ${"EP: an unknown earned filter"}
      ${`/admin/agent-bonuses/${MONTH}?page=2`}     | ${400} | ${"EP: unknown query parameter"}
    `("answers $status for $path: $reason", async ({ path, status }) => {
      await recordFact(MONTH, { kind: "delivered_order", commission: "100" })
      setFlag(true)
      expect((await get(path)).status).toBe(status)
    })

    it.each`
      query              | status | reason
      ${"limit=1"}       | ${200} | ${"BVA: limit lower bound"}
      ${"limit=120"}     | ${200} | ${"BVA: limit upper bound"}
      ${"limit=0"}       | ${400} | ${"BVA: just below the limit lower bound"}
      ${"limit=121"}     | ${400} | ${"BVA: just above the limit upper bound"}
      ${"offset=0"}      | ${200} | ${"BVA: offset lower bound"}
      ${"offset=-1"}     | ${400} | ${"BVA: just below the offset lower bound"}
      ${"month=2026-11"} | ${400} | ${"EP: unknown query parameter"}
    `("answers $status for $query: $reason", async ({ query, status }) => {
      setFlag(true)
      expect((await get(`/admin/agent-bonuses?${query}`)).status).toBe(status)
    })

    it("hides Agent bonuses in the shared sidebar while the flag is off and shows it once released", async () => {
      const settings = () =>
        getContainer().resolve<SettingsTypes.ISettingsModuleService>(
          Modules.SETTINGS,
        )
      const navEntry = async () =>
        (await settings().getSystemDefaultLayoutConfiguration("sidebar"))
          ?.configuration.widgets["core:nav:/agent-bonuses"]

      setFlag(false)
      await syncAgentBonusNavigation(getContainer())
      await syncAgentBonusNavigation(getContainer())
      expect(await navEntry()).toEqual({ hidden: true })

      setFlag(true)
      await syncAgentBonusNavigation(getContainer())
      expect(await navEntry()).toEqual({ hidden: false })
    })
  },
})
