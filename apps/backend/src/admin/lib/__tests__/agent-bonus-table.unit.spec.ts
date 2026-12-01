import { compareDecimals, viewAgents, viewMonths } from "../agent-bonus-table"
import type { AgentBonusAgent, AgentBonusMonth } from "../agent-bonus-api"

const agent = (
  name: string | null,
  delivery_count: number,
  points: string,
  amount: string | null,
  id = `agent_${name ?? "unnamed"}`,
): AgentBonusAgent => ({ agent: { id, name }, delivery_count, points, amount })

/** Most points first, as the month's read returns them. */
const AGENTS = [
  agent("Morten Jensen", 12, "937.2", "8.58"),
  agent("Daniel Halawi", 6, "432", "3.95"),
  agent("Ida Holm", 25, "120.5", "0"),
  agent(null, 1, "40", "0.36", "dagent_01NONAME"),
]
const VIEW = {
  sorting: { id: "points", desc: true },
  search: "",
  filtering: {},
  pagination: { pageIndex: 0, pageSize: 20 },
}
const names = (result: ReturnType<typeof viewAgents>) =>
  result.agents.map(({ agent }) => agent.name ?? agent.id)

describe("compareDecimals: exact decimal strings, never floats", () => {
  it.each([
    { a: "9.5", b: "10", expected: -1, reason: "EP: shorter integer part" },
    {
      a: "10",
      b: "10.00",
      expected: 0,
      reason: "BVA: trailing zeros are equal",
    },
    {
      a: "0.1",
      b: "0.09",
      expected: 1,
      reason: "EP: compares decimals digit by digit",
    },
    { a: "-295.44", b: "0", expected: -1, reason: "EP: a negative amount" },
    { a: "-1", b: "-2", expected: 1, reason: "EP: two negatives" },
    {
      a: "12345678901234567890.01",
      b: "12345678901234567890.02",
      expected: -1,
      reason: "BVA: beyond float precision",
    },
  ])("compares $a with $b ($reason)", ({ a, b, expected }) => {
    expect(Math.sign(compareDecimals(a, b))).toBe(expected)
  })
})

describe("viewAgents: the agents table searched, sorted, filtered and paged in the browser (#289)", () => {
  it("keeps most points first by default and counts every agent", () => {
    const result = viewAgents(AGENTS, VIEW)
    expect(names(result)).toEqual([
      "Morten Jensen",
      "Daniel Halawi",
      "Ida Holm",
      "dagent_01NONAME",
    ])
    expect(result.count).toBe(4)
  })

  it("searches the name case-insensitively, or the ID when the name is missing", () => {
    expect(names(viewAgents(AGENTS, { ...VIEW, search: " HAL " }))).toEqual([
      "Daniel Halawi",
    ])
    expect(names(viewAgents(AGENTS, { ...VIEW, search: "01noname" }))).toEqual([
      "dagent_01NONAME",
    ])
  })

  it("sorts by name, deliveries and amount, no name and no pool last", () => {
    const sorted = (id: string, desc: boolean, rows = AGENTS) =>
      names(viewAgents(rows, { ...VIEW, sorting: { id, desc } }))
    expect(sorted("name", false)).toEqual([
      "Daniel Halawi",
      "Ida Holm",
      "Morten Jensen",
      "dagent_01NONAME",
    ])
    expect(sorted("name", true)).toEqual([
      "Morten Jensen",
      "Ida Holm",
      "Daniel Halawi",
      "dagent_01NONAME",
    ])
    expect(sorted("delivery_count", true)[0]).toBe("Ida Holm")
    const noPool = [...AGENTS, agent("No pool", 2, "10", null)]
    expect(sorted("amount", false, noPool).at(-1)).toBe("No pool")
    expect(sorted("amount", true, noPool).at(-1)).toBe("No pool")
  })

  it("filters by earned amount and by a minimum of deliveries", () => {
    expect(
      names(viewAgents(AGENTS, { ...VIEW, filtering: { amount: "none" } })),
    ).toEqual(["Ida Holm"])
    expect(
      names(
        viewAgents(AGENTS, { ...VIEW, filtering: { delivery_count: "10" } }),
      ),
    ).toEqual(["Morten Jensen", "Ida Holm"])
  })

  it("pages the matching agents and counts them all", () => {
    const result = viewAgents(AGENTS, {
      ...VIEW,
      pagination: { pageIndex: 1, pageSize: 3 },
    })
    expect(names(result)).toEqual(["dagent_01NONAME"])
    expect(result.count).toBe(4)
  })
})

const bonusMonth = (
  month: string,
  overrides: Partial<AgentBonusMonth> = {},
): AgentBonusMonth => ({
  month,
  status: "finalized",
  cut_off_at: null,
  finalized_at: `${month}-28T00:00:00.000Z`,
  calculated_at: null,
  commission: "0",
  reversals: "0",
  compensation: "0",
  carried_loss_in: "0",
  balance: "0",
  pool: "100",
  all_points: "0",
  total_awarded: "99.9",
  retained_remainder: "0.1",
  carried_loss_out: "0",
  evidence_warning: null,
  ...overrides,
})

/** Newest first, as the list returns them. */
const MONTHS = [
  bonusMonth("2026-12", {
    status: "provisional",
    finalized_at: null,
    pool: "12.536",
    total_awarded: "12.53",
  }),
  bonusMonth("2026-11", {
    status: "provisional",
    finalized_at: null,
    pool: "3041.408",
    total_awarded: "3041.28",
  }),
  // Finalized on 30 Nov, after its 8 Nov due day, with an evidence warning.
  bonusMonth("2026-10", {
    finalized_at: "2026-11-30T00:05:00.000Z",
    pool: "2538.616",
    total_awarded: "2538.5",
    evidence_warning: { problems: [{ code: "missing", count: 1 }] },
  }),
  bonusMonth("2026-09", {
    finalized_at: "2026-10-08T00:05:00.000Z",
    pool: null,
    total_awarded: "0",
  }),
]
const MONTHS_VIEW = {
  sorting: { id: "month", desc: true },
  search: "",
  filtering: {},
  pagination: { pageIndex: 0, pageSize: 12 },
}
const monthNames = (result: ReturnType<typeof viewMonths>) =>
  result.months.map(({ month }) => month)

describe("viewMonths: the months table sorted, filtered and paged in the browser (#289)", () => {
  it.each([
    {
      status: ["provisional"],
      expected: ["2026-12", "2026-11"],
      reason: "EP: provisional months",
    },
    {
      status: ["finalized"],
      expected: ["2026-10", "2026-09"],
      reason: "EP: finalized months",
    },
    {
      status: ["finalized_late"],
      expected: ["2026-10"],
      reason: "EP: after the 8th",
    },
    {
      status: ["evidence_warning"],
      expected: ["2026-10"],
      reason: "EP: incomplete evidence",
    },
    {
      status: ["provisional", "finalized_late"],
      expected: ["2026-12", "2026-11", "2026-10"],
      reason: "EP: any of several statuses",
    },
    {
      status: [],
      expected: ["2026-12", "2026-11", "2026-10", "2026-09"],
      reason: "BVA: no status is every month",
    },
  ])("filters $status ($reason)", ({ status, expected }) => {
    expect(
      monthNames(viewMonths(MONTHS, { ...MONTHS_VIEW, filtering: { status } })),
    ).toEqual(expected)
  })

  it("sorts by pool and total awarded, a month without a pool last", () => {
    const sorted = (id: string, desc: boolean) =>
      monthNames(viewMonths(MONTHS, { ...MONTHS_VIEW, sorting: { id, desc } }))
    expect(sorted("pool", true)).toEqual([
      "2026-11",
      "2026-10",
      "2026-12",
      "2026-09",
    ])
    expect(sorted("pool", false)).toEqual([
      "2026-12",
      "2026-10",
      "2026-11",
      "2026-09",
    ])
    expect(sorted("total_awarded", false)[0]).toBe("2026-09")
    expect(sorted("month", false)).toEqual([
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ])
  })

  it("pages the matching months and counts them all", () => {
    const result = viewMonths(MONTHS, {
      ...MONTHS_VIEW,
      pagination: { pageIndex: 1, pageSize: 3 },
    })
    expect(monthNames(result)).toEqual(["2026-09"])
    expect(result.count).toBe(4)
  })
})
