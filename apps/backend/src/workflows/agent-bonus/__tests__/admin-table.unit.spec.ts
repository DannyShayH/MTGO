import {
  isFinalizedLate,
  monthNeighbours,
  pageAgents,
  pageMonths,
  type AgentTableQuery,
  type MonthTableQuery,
} from "../admin-table"

const agent = (
  name: string | null,
  delivery_count: number,
  points: string,
  amount: string | null,
  id = `agent_${name ?? "unnamed"}`,
) => ({ agent: { id, name }, delivery_count, points, amount })

/** Most points first, as the month's read returns them. */
const AGENTS = [
  agent("Morten Jensen", 12, "937.2", "8.58"),
  agent("Daniel Halawi", 6, "432", "3.95"),
  agent("Ida Holm", 25, "120.5", "0"),
  agent(null, 1, "40", "0.36", "dagent_01NONAME"),
]

const DEFAULTS: AgentTableQuery = { order: "-points", limit: 20, offset: 0 }
const names = (result: ReturnType<typeof pageAgents>) =>
  result.agents.map(({ agent }) => agent.name ?? agent.id)

describe("Agent bonus agents table", () => {
  it("keeps most points first by default and counts every agent", () => {
    const result = pageAgents(AGENTS, DEFAULTS)
    expect(names(result)).toEqual([
      "Morten Jensen",
      "Daniel Halawi",
      "Ida Holm",
      "dagent_01NONAME",
    ])
    expect(result.count).toBe(4)
  })

  it("searches the name case-insensitively, or the ID when the name is missing", () => {
    expect(names(pageAgents(AGENTS, { ...DEFAULTS, q: "hal" }))).toEqual([
      "Daniel Halawi",
    ])
    expect(names(pageAgents(AGENTS, { ...DEFAULTS, q: "01noname" }))).toEqual([
      "dagent_01NONAME",
    ])
    expect(pageAgents(AGENTS, { ...DEFAULTS, q: "nobody" })).toEqual({
      agents: [],
      count: 0,
    })
  })

  it("sorts by name, deliveries and amount in both directions", () => {
    expect(names(pageAgents(AGENTS, { ...DEFAULTS, order: "name" }))).toEqual([
      "Daniel Halawi",
      "Ida Holm",
      "Morten Jensen",
      // No name sorts by ID, after the names.
      "dagent_01NONAME",
    ])
    expect(
      names(pageAgents(AGENTS, { ...DEFAULTS, order: "-delivery_count" })),
    ).toEqual(["Ida Holm", "Morten Jensen", "Daniel Halawi", "dagent_01NONAME"])
    expect(names(pageAgents(AGENTS, { ...DEFAULTS, order: "amount" }))).toEqual(
      ["Ida Holm", "dagent_01NONAME", "Daniel Halawi", "Morten Jensen"],
    )
  })

  it("compares points and amounts as exact decimals, not text", () => {
    const rows = [agent("A", 1, "9.5", "9.5"), agent("B", 1, "10", "10")]
    expect(names(pageAgents(rows, { ...DEFAULTS, order: "-points" }))).toEqual([
      "B",
      "A",
    ])
    expect(names(pageAgents(rows, { ...DEFAULTS, order: "-amount" }))).toEqual([
      "B",
      "A",
    ])
  })

  it("puts an estimate without a pool last whichever way amounts are sorted", () => {
    const rows = [agent("A", 1, "5", null), agent("B", 1, "10", null)]
    const withPool = [...rows, agent("C", 1, "1", "1")]
    expect(
      names(pageAgents(withPool, { ...DEFAULTS, order: "amount" }))[0],
    ).toBe("C")
    expect(
      names(pageAgents(withPool, { ...DEFAULTS, order: "-amount" }))[0],
    ).toBe("C")
  })

  it("filters to agents who earned an amount, or to those who earned none", () => {
    expect(
      names(pageAgents(AGENTS, { ...DEFAULTS, earned: "amount" })),
    ).toEqual(["Morten Jensen", "Daniel Halawi", "dagent_01NONAME"])
    const none = [...AGENTS, agent("No pool", 2, "10", null)]
    expect(names(pageAgents(none, { ...DEFAULTS, earned: "none" }))).toEqual([
      "Ida Holm",
      "No pool",
    ])
  })

  it("filters to agents with at least a number of deliveries", () => {
    expect(
      names(pageAgents(AGENTS, { ...DEFAULTS, min_deliveries: 10 })),
    ).toEqual(["Morten Jensen", "Ida Holm"])
  })

  it("pages the filtered agents and counts them all", () => {
    const result = pageAgents(AGENTS, { ...DEFAULTS, limit: 2, offset: 2 })
    expect(names(result)).toEqual(["Ida Holm", "dagent_01NONAME"])
    expect(result.count).toBe(4)
  })
})

const month = (
  name: string,
  overrides: Partial<{
    status: "provisional" | "finalized"
    finalized_at: string | null
    pool: string | null
    total_awarded: string
    evidence_warning: { problems: { code: string; count: number }[] } | null
  }> = {},
) => ({
  month: name,
  status: "finalized" as const,
  finalized_at: `${name === "2026-12" ? "2027-01" : name.slice(0, 5) + String(Number(name.slice(5)) + 1).padStart(2, "0")}-08T00:05:00.000Z`,
  pool: "100",
  total_awarded: "99.9",
  evidence_warning: null,
  ...overrides,
})

/** Newest first, as the list returns them. */
const MONTHS = [
  month("2026-12", {
    status: "provisional",
    finalized_at: null,
    pool: "12.536",
    total_awarded: "12.53",
  }),
  month("2026-11", {
    status: "provisional",
    finalized_at: null,
    pool: "3041.408",
    total_awarded: "3041.28",
  }),
  // Finalized on 30 Nov, after its 8 Nov due day.
  month("2026-10", {
    finalized_at: "2026-11-30T00:05:00.000Z",
    pool: "2538.616",
    total_awarded: "2538.5",
    evidence_warning: { problems: [{ code: "missing", count: 1 }] },
  }),
  month("2026-09", { pool: null, total_awarded: "0" }),
]
const MONTH_DEFAULTS: MonthTableQuery = {
  order: "-month",
  limit: 12,
  offset: 0,
}
const monthNames = (result: ReturnType<typeof pageMonths>) =>
  result.months.map(({ month }) => month)

describe("Agent bonus months table", () => {
  it.each([
    {
      finalized_at: "2026-11-08T22:30:00Z",
      expected: false,
      reason: "BVA: 23:30 Copenhagen on the 8th, the last minute on time",
    },
    {
      finalized_at: "2026-11-08T23:30:00Z",
      expected: true,
      reason: "BVA: 00:30 Copenhagen on the 9th, the first hour late",
    },
    {
      finalized_at: "2026-11-30T00:05:00Z",
      expected: true,
      reason: "EP: weeks after the due day",
    },
    {
      finalized_at: null,
      expected: false,
      reason: "EP: provisional, never late",
    },
  ])(
    "names a month finalized at $finalized_at late: $expected ($reason)",
    ({ finalized_at, expected }) => {
      expect(isFinalizedLate(month("2026-10", { finalized_at }))).toBe(expected)
    },
  )

  it("keeps newest first by default", () => {
    expect(monthNames(pageMonths(MONTHS, MONTH_DEFAULTS))).toEqual([
      "2026-12",
      "2026-11",
      "2026-10",
      "2026-09",
    ])
  })

  it("filters by status, finalized late and evidence warning, any of them", () => {
    const by = (status: MonthTableQuery["status"]) =>
      monthNames(pageMonths(MONTHS, { ...MONTH_DEFAULTS, status }))
    expect(by(["provisional"])).toEqual(["2026-12", "2026-11"])
    expect(by(["finalized"])).toEqual(["2026-10", "2026-09"])
    expect(by(["finalized_late"])).toEqual(["2026-10"])
    expect(by(["evidence_warning"])).toEqual(["2026-10"])
    expect(by(["provisional", "finalized_late"])).toEqual([
      "2026-12",
      "2026-11",
      "2026-10",
    ])
  })

  it("sorts by pool and total awarded, a month without a pool last", () => {
    expect(
      monthNames(pageMonths(MONTHS, { ...MONTH_DEFAULTS, order: "-pool" })),
    ).toEqual(["2026-11", "2026-10", "2026-12", "2026-09"])
    expect(
      monthNames(pageMonths(MONTHS, { ...MONTH_DEFAULTS, order: "pool" })),
    ).toEqual(["2026-12", "2026-10", "2026-11", "2026-09"])
    expect(
      monthNames(
        pageMonths(MONTHS, { ...MONTH_DEFAULTS, order: "total_awarded" }),
      ),
    ).toEqual(["2026-09", "2026-12", "2026-10", "2026-11"])
    expect(
      monthNames(pageMonths(MONTHS, { ...MONTH_DEFAULTS, order: "month" })),
    ).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"])
  })

  it("pages the matching months and counts them all", () => {
    const result = pageMonths(MONTHS, {
      ...MONTH_DEFAULTS,
      limit: 1,
      offset: 1,
    })
    expect(monthNames(result)).toEqual(["2026-11"])
    expect(result.count).toBe(4)
  })
})

describe("Agent bonus month neighbours", () => {
  it.each([
    {
      shown: "2026-11",
      expected: ["2026-10", "2026-12"],
      reason: "EP: a month between the first and the current one",
    },
    {
      shown: "2026-09",
      expected: [null, "2026-10"],
      reason: "BVA: the first Bonus month has none before it",
    },
    {
      shown: "2026-12",
      expected: ["2026-11", null],
      reason: "BVA: the current month has none after it",
    },
  ])(
    "steps from $shown within 2026-09 to 2026-12 ($reason)",
    ({ shown, expected }) => {
      const { previous_month, next_month } = monthNeighbours(
        shown,
        "2026-09",
        "2026-12",
      )
      expect([previous_month, next_month]).toEqual(expected)
    },
  )

  it("steps across a year", () => {
    expect(monthNeighbours("2026-01", "2025-06", "2026-12")).toEqual({
      previous_month: "2025-12",
      next_month: "2026-02",
    })
  })
})
