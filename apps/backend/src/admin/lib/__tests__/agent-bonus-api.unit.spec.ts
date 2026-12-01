import { pageOfMonth, stepTargets } from "../agent-bonus-api"

describe("pageOfMonth: the newest-first months table's page holding a month (#289)", () => {
  it.each([
    { month: "2026-12", expected: 0, reason: "BVA: the newest month" },
    {
      month: "2026-01",
      expected: 0,
      reason: "BVA: the twelfth month, last on the first page",
    },
    {
      month: "2025-12",
      expected: 1,
      reason: "BVA: the thirteenth month, first on the second page",
    },
    { month: "2024-12", expected: 2, reason: "EP: two years back" },
    {
      month: "2027-01",
      expected: 0,
      reason: "EP: newer than the newest listed stays on the first page",
    },
  ])("finds page $expected for $month ($reason)", ({ month, expected }) => {
    expect(pageOfMonth("2026-12", month, 12)).toBe(expected)
  })
})

describe("stepTargets: the month step's targets from the months already read (#289)", () => {
  // Newest first, as the list returns them.
  const MONTHS = ["2026-12", "2026-11", "2026-10"].map((month) => ({ month }))

  it.each([
    {
      month: "2026-11",
      expected: ["2026-10", "2026-12"],
      reason: "EP: a month in between",
    },
    {
      month: "2026-10",
      expected: [null, "2026-11"],
      reason: "BVA: the first month",
    },
    {
      month: "2026-12",
      expected: ["2026-11", null],
      reason: "BVA: the newest month",
    },
    {
      month: "2020-01",
      expected: null,
      reason: "EP: a month not read, so the API decides",
    },
  ])("steps from $month ($reason)", ({ month, expected }) => {
    const targets = stepTargets(MONTHS, month)
    expect(targets && [targets.previous, targets.next]).toEqual(expected)
  })
})
