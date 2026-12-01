import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  bonusMonths,
  parseDeliverySort,
  selectBonusMonth,
  sortBonusDeliveries,
} from "../bonus-months.ts"

const delivery = (id: string, handover_at: string, points: string | null) => ({
  id,
  order_reference: Number(id.replace(/\D/g, "")) || 1,
  handover_at,
  picked_up_at: null,
  calculation:
    points === null
      ? null
      : { food_value: points, points, time_bonus: false, rating_bonus: false },
  amount: null,
})

const provisional = (month: string, amount: string | null) => ({
  month,
  calculated_at: "2026-12-01T09:13:00.000Z",
  status: "provisional" as const,
  pool: amount === null ? ("none" as const) : ("funded" as const),
  estimate: amount === null ? null : { amount, delivery_count: 1 },
  deliveries: [],
})

const finalized = (month: string, amount: string, pool = "funded") => ({
  month,
  status: "finalized" as const,
  finalized_at: "2026-11-30T00:05:00.000Z",
  pool: pool as "funded" | "none",
  award: { amount, points: "432", delivery_count: 1 },
  deliveries: [],
})

/** As the API answers on 1 December: November still provisional. */
const BONUS = {
  ...provisional("2026-12", "8.58"),
  earlier_provisional: [provisional("2026-11", "3041.28")],
  finalized: [
    finalized("2026-10", "2538.5"),
    finalized("2026-09", "0", "none"),
  ],
  final_total: { year: 2026, amount: "2538.5" },
}

describe("bonusMonths", () => {
  it("lists the current, earlier provisional and finalized months newest first", () => {
    const months = bonusMonths(BONUS)
    assert.deepEqual(
      months.map(({ month, isFinal }) => [month, isFinal]),
      [
        ["2026-12", false],
        ["2026-11", false],
        ["2026-10", true],
        ["2026-09", true],
      ],
    )
  })

  it("gives each month its amount: the estimate while provisional, the award once final, none without a pool", () => {
    const amounts = bonusMonths(BONUS).map(({ amount }) => amount)
    assert.deepEqual(amounts, ["8.58", "3041.28", "2538.5", null])
  })

  it("keeps a final DKK 0.00 award from a pool as an amount, unlike no pool", () => {
    const [award] = bonusMonths({
      ...BONUS,
      earlier_provisional: [],
      finalized: [finalized("2026-11", "0")],
    }).slice(1)
    assert.equal(award.amount, "0")
  })

  it("gives no amount to a provisional month without an estimate", () => {
    const [current] = bonusMonths({ ...BONUS, ...provisional("2026-12", null) })
    assert.equal(current.amount, null)
  })
})

describe("selectBonusMonth", () => {
  const months = bonusMonths(BONUS)

  const cases = [
    {
      requested: undefined,
      expected: ["2026-12", "2026-11", null],
      reason: "BVA: the current month by default has no later month",
    },
    {
      requested: "2026-11",
      expected: ["2026-11", "2026-10", "2026-12"],
      reason: "EP: an earlier provisional month has both neighbours",
    },
    {
      requested: "2026-09",
      expected: ["2026-09", null, "2026-10"],
      reason: "BVA: the agent's first month has no month before it",
    },
  ]
  for (const { requested, expected, reason } of cases)
    it(`shows ${requested ?? "the default"} with its neighbours (${reason})`, () => {
      const { shown, previous, next } = selectBonusMonth(months, requested)
      assert.deepEqual([shown.month, previous, next], expected)
    })

  it("falls back to the current month for a month the agent does not have or a malformed one", () => {
    assert.equal(selectBonusMonth(months, "2020-01").shown.month, "2026-12")
    assert.equal(selectBonusMonth(months, "november").shown.month, "2026-12")
    assert.equal(
      selectBonusMonth(months, ["2026-11", "2026-10"]).shown.month,
      "2026-11",
    )
  })
})

describe("sortBonusDeliveries", () => {
  const deliveries = [
    delivery("d1", "2026-11-03T10:00:00.000Z", "76"),
    delivery("d2", "2026-11-20T10:00:00.000Z", null),
    delivery("d3", "2026-11-12T10:00:00.000Z", "104.5"),
    delivery("d4", "2026-11-05T10:00:00.000Z", "9.5"),
  ]

  it("puts the newest handover first", () => {
    assert.deepEqual(
      sortBonusDeliveries(deliveries, "newest").map(({ id }) => id),
      ["d2", "d3", "d4", "d1"],
    )
  })

  it("puts the most points first, comparing numbers, and a delivery without points last", () => {
    assert.deepEqual(
      sortBonusDeliveries(deliveries, "points").map(({ id }) => id),
      ["d3", "d1", "d4", "d2"],
    )
  })

  it("reads the sort from the address, newest by default", () => {
    assert.equal(parseDeliverySort("points"), "points")
    assert.equal(parseDeliverySort(undefined), "newest")
    assert.equal(parseDeliverySort("cheapest"), "newest")
  })
})
