import {
  calculateBonusAmount,
  calculateBonusAwards,
  calculateBonusFunding,
  calculateBonusPoints,
  calculateFinalizedDeliveryAmount,
  latestMonthDueForFinalization,
  monthsFrom,
} from "../calculation"
import { copenhagenMonthPeriod } from "../../shared/copenhagen-time"

describe("delivery Bonus points", () => {
  it("preserves the exact VAT-exclusive food value", () => {
    expect(calculateBonusPoints("50.31", "2026-01-15T11:00:00Z", null)).toEqual(
      {
        food_value: "40.248",
        time_bonus: false,
        rating_bonus: false,
        points: "40.248",
      },
    )
  })

  it.each([
    {
      pickup: "2026-01-15T04:59:59Z",
      expected: true,
      reason: "BVA: one second before 06:00",
    },
    {
      pickup: "2026-01-15T05:00:00Z",
      expected: true,
      reason: "BVA: exactly 06:00",
    },
    {
      pickup: "2026-01-15T07:59:59Z",
      expected: true,
      reason: "BVA: one second before 09:00",
    },
    {
      pickup: "2026-01-15T08:00:00Z",
      expected: false,
      reason: "BVA: exactly 09:00",
    },
    {
      pickup: "2026-01-15T19:59:59Z",
      expected: false,
      reason: "BVA: one second before 21:00",
    },
    {
      pickup: "2026-01-15T20:00:00Z",
      expected: true,
      reason: "BVA: exactly 21:00",
    },
    {
      pickup: "2026-03-29T00:30:00Z",
      expected: true,
      reason: "EP: before spring clock change",
    },
    {
      pickup: "2026-03-29T01:30:00Z",
      expected: true,
      reason: "EP: after spring clock change",
    },
    {
      pickup: "2026-10-25T00:30:00Z",
      expected: true,
      reason: "EP: first repeated autumn hour",
    },
    {
      pickup: "2026-10-25T01:30:00Z",
      expected: true,
      reason: "EP: second repeated autumn hour",
    },
  ])("$reason", ({ pickup, expected }) => {
    expect(calculateBonusPoints("250", pickup, null).time_bonus).toBe(expected)
  })

  it.each([
    { rating: 4, expected: true, reason: "BVA: lowest bonus rating" },
    { rating: 5, expected: true, reason: "BVA: highest rating" },
    { rating: 3, expected: false, reason: "BVA: below bonus rating" },
    { rating: null, expected: false, reason: "EP: missing feedback" },
  ])("$reason", ({ rating, expected }) => {
    expect(
      calculateBonusPoints("250", "2026-01-15T21:00:00Z", rating),
    ).toMatchObject({
      rating_bonus: expected,
      points: expected ? "275" : "250",
    })
  })
})

it("ends the Copenhagen December at the start of the next year", () => {
  const period = copenhagenMonthPeriod("2026-12")
  expect(period.starts_at.toISOString()).toBe("2026-11-30T23:00:00.000Z")
  expect(period.ends_at.toISOString()).toBe("2026-12-31T23:00:00.000Z")
})

describe("Bonus funding and pool", () => {
  const commission = (amount: string) => ({
    kind: "delivered_order" as const,
    commission: amount,
    food_credit: "0",
    funded_by: "customer" as const,
  })
  const compensation = (amount: string) => ({
    kind: "prepared_food_compensation" as const,
    commission: "0",
    food_credit: amount,
    funded_by: "mtogo" as const,
  })

  it.each([
    {
      entries: [commission("1000"), compensation("300")],
      expected: {
        commission: "1000",
        reversals: "0",
        compensation: "300",
        carried_loss_in: "0",
        balance: "700",
        pool: "140",
      },
      reason: "EP: 20% of commission after MTOGO-funded compensation",
    },
    {
      entries: [commission("1000"), commission("-50")],
      expected: { commission: "1000", reversals: "50", balance: "950" },
      reason: "EP: a refund counts only through the commission it reverses",
    },
    {
      // A cancelled DKK 250 Order with DKK 120 compensation and a pending
      // refund obligation: the obligation is never a journal fact.
      entries: [commission("1000"), compensation("120")],
      expected: { compensation: "120", balance: "880", pool: "176" },
      reason: "EP: a cancelled Order's compensation, not its refund",
    },
    {
      entries: [
        { ...commission("100"), food_credit: "400" },
        // As closure books a service-fee difference: MTOGO-funded, and
        // only its `service_fee` (which funding has no field for) is set.
        {
          kind: "service_fee_difference" as const,
          commission: "0",
          food_credit: "0",
          funded_by: "mtogo" as const,
        },
      ],
      expected: { compensation: "0", balance: "100", pool: "20" },
      reason: "EP: service fees and Customer-funded food credits never count",
    },
  ])("funds the month: $reason", ({ entries, expected }) => {
    expect(calculateBonusFunding(entries)).toMatchObject(expected)
  })

  it.each([
    { entries: [], expected: null, reason: "EP: no facts" },
    {
      entries: [commission("120"), compensation("120.01")],
      expected: null,
      reason: "BVA: one øre below zero",
    },
    {
      entries: [commission("120"), compensation("120")],
      expected: null,
      reason: "BVA: zero funding",
    },
    {
      entries: [commission("120.01"), compensation("120")],
      expected: "0.002",
      reason: "BVA: one øre above zero",
    },
  ])("pools 20% of positive funding only: $reason", ({ entries, expected }) => {
    expect(calculateBonusFunding(entries).pool).toBe(expected)
  })

  it.each([
    {
      carriedLossIn: "1000",
      expected: null,
      reason: "BVA: loss equals commission",
    },
    {
      carriedLossIn: "999.99",
      expected: "0.002",
      reason: "BVA: one øre earned back",
    },
    { carriedLossIn: "400", expected: "120", reason: "EP: part earned back" },
  ])(
    "subtracts a carried loss first: $reason",
    ({ carriedLossIn, expected }) => {
      expect(
        calculateBonusFunding([commission("1000")], carriedLossIn).pool,
      ).toBe(expected)
    },
  )

  it.each([
    {
      entries: [commission("100"), compensation("300")],
      carriedLossIn: "0",
      expected: { balance: "-200", pool: null, carried_loss_out: "200" },
      reason: "EP: January, 100 commission and 300 compensation, carries 200",
    },
    {
      entries: [commission("1000"), compensation("300")],
      carriedLossIn: "200",
      expected: {
        carried_loss_in: "200",
        balance: "500",
        pool: "100",
        carried_loss_out: "0",
      },
      reason: "EP: February earns the 200 back first, then pools 100",
    },
    {
      entries: [commission("120"), compensation("120")],
      carriedLossIn: "0",
      expected: { balance: "0", pool: null, carried_loss_out: "0" },
      reason: "BVA: a zero balance carries nothing",
    },
    {
      entries: [commission("120"), compensation("120.01")],
      carriedLossIn: "0",
      expected: { pool: null, carried_loss_out: "0.01" },
      reason: "BVA: one øre below zero carries one øre",
    },
  ])(
    "carries a negative balance to the next month: $reason",
    ({ entries, carriedLossIn, expected }) => {
      expect(calculateBonusFunding(entries, carriedLossIn)).toMatchObject(
        expected,
      )
    },
  )
})

describe("Bonus amounts", () => {
  it.each([
    {
      pool: "140",
      allPoints: "400",
      points: "300",
      expected: "105",
      reason: "EP: in proportion to points",
    },
    {
      pool: "100",
      allPoints: "150",
      points: "50",
      expected: "33.33",
      reason: "EP: DKK 100.00 by three equal agents, MTOGO retaining 0.01",
    },
    {
      pool: "1",
      allPoints: "100",
      points: "1",
      expected: "0.01",
      reason: "BVA: exactly one øre",
    },
    {
      pool: "1",
      allPoints: "100",
      points: "0.99",
      expected: "0",
      reason: "BVA: just below one øre gives DKK 0.00",
    },
    {
      pool: "1",
      allPoints: "100",
      points: "1.01",
      expected: "0.01",
      reason: "BVA: just above one øre rounds down to it",
    },
    {
      pool: "140.002",
      allPoints: "152",
      points: "76",
      expected: "70",
      reason: "EP: rounded down, never up",
    },
    {
      pool: null,
      allPoints: "10",
      points: "10",
      expected: null,
      reason: "EP: no pool",
    },
    {
      pool: "100",
      allPoints: "0",
      points: "0",
      expected: null,
      reason: "BVA: no points",
    },
    {
      pool: "100",
      allPoints: "10",
      points: "0",
      expected: null,
      reason: "BVA: an agent without points while others have some",
    },
  ])("$reason", ({ pool, allPoints, points, expected }) => {
    expect(calculateBonusAmount(pool, allPoints, points)).toBe(expected)
  })
})

describe("Bonus awards for a month", () => {
  const delivered = (agent_id: string, points: string, refunded = false) => ({
    agent_id,
    points,
    fully_refunded: refunded,
  })

  it.each([
    {
      pool: "100",
      deliveries: [
        delivered("agent_a", "10"),
        delivered("agent_b", "10"),
        delivered("agent_c", "5"),
        delivered("agent_c", "5"),
      ],
      expected: {
        all_points: "30",
        dkk_per_point: "3.33333333333333333333",
        total_awarded: "99.99",
        retained_remainder: "0.01",
        awards: [
          {
            agent_id: "agent_a",
            points: "10",
            delivery_count: 1,
            amount: "33.33",
          },
          {
            agent_id: "agent_b",
            points: "10",
            delivery_count: 1,
            amount: "33.33",
          },
          {
            agent_id: "agent_c",
            points: "10",
            delivery_count: 2,
            amount: "33.33",
          },
        ],
      },
      reason: "EP: shared by points, each rounded down, MTOGO retains the rest",
    },
    {
      pool: "1",
      deliveries: [delivered("agent_a", "1000"), delivered("agent_b", "1")],
      expected: {
        all_points: "1001",
        total_awarded: "0.99",
        retained_remainder: "0.01",
        awards: [
          expect.objectContaining({ agent_id: "agent_a", amount: "0.99" }),
          { agent_id: "agent_b", points: "1", delivery_count: 1, amount: "0" },
        ],
      },
      reason: "BVA: a share below one øre keeps a DKK 0.00 award",
    },
    {
      pool: null,
      deliveries: [delivered("agent_a", "40.248")],
      expected: {
        all_points: "40.248",
        dkk_per_point: null,
        total_awarded: "0",
        retained_remainder: "0",
        awards: [
          {
            agent_id: "agent_a",
            points: "40.248",
            delivery_count: 1,
            amount: "0",
          },
        ],
      },
      reason: "EP: no pool gives every agent with points a DKK 0.00 award",
    },
    {
      pool: "200",
      deliveries: [],
      expected: {
        all_points: "0",
        dkk_per_point: null,
        total_awarded: "0",
        retained_remainder: "200",
        awards: [],
      },
      reason: "BVA: no points, so MTOGO retains the whole pool",
    },
    {
      pool: "100",
      deliveries: [
        delivered("agent_a", "50"),
        delivered("agent_a", "30", true),
        delivered("agent_b", "50"),
        delivered("agent_c", "20", true),
      ],
      expected: {
        all_points: "100",
        awards: [
          {
            agent_id: "agent_a",
            points: "50",
            delivery_count: 1,
            amount: "50",
          },
          {
            agent_id: "agent_b",
            points: "50",
            delivery_count: 1,
            amount: "50",
          },
        ],
      },
      reason:
        "EP: a delivered Order fully refunded before finalization earns no points",
    },
  ])("$reason", ({ pool, deliveries, expected }) => {
    expect(calculateBonusAwards(pool, deliveries)).toMatchObject(expected)
  })

  it("keeps with each award exactly the deliveries it counts, so the count never differs from them", () => {
    const counted = delivered("agent_a", "50")
    const refunded = delivered("agent_a", "30", true)
    const [award] = calculateBonusAwards("100", [counted, refunded]).awards
    expect(award.deliveries).toEqual([counted])
    expect(award.delivery_count).toBe(award.deliveries.length)
  })
})

describe("the latest month due for finalization", () => {
  it.each([
    {
      now: "2026-03-07T22:59:59Z",
      expected: "2026-01",
      reason: "BVA: one second before 00:00 Copenhagen on the 8th (winter)",
    },
    {
      now: "2026-03-07T23:00:00Z",
      expected: "2026-02",
      reason: "BVA: exactly 00:00 Copenhagen on the 8th (winter)",
    },
    {
      now: "2026-07-07T21:59:59Z",
      expected: "2026-05",
      reason: "BVA: one second before 00:00 Copenhagen on the 8th (summer)",
    },
    {
      now: "2026-07-07T22:00:00Z",
      expected: "2026-06",
      reason: "BVA: exactly 00:00 Copenhagen on the 8th (summer)",
    },
    {
      now: "2026-01-20T12:00:00Z",
      expected: "2025-12",
      reason: "EP: later in the month, across the year boundary",
    },
    {
      now: "2026-01-01T00:30:00Z",
      expected: "2025-11",
      reason: "EP: before the 8th, the month before the previous one",
    },
  ])("$reason", ({ now, expected }) => {
    expect(latestMonthDueForFinalization(new Date(now))).toBe(expected)
  })
})

describe("the months to finalize", () => {
  it.each([
    {
      from: "2026-03",
      to: "2026-03",
      expected: ["2026-03"],
      reason: "EP: one month",
    },
    {
      from: "2025-11",
      to: "2026-02",
      expected: ["2025-11", "2025-12", "2026-01", "2026-02"],
      reason: "EP: oldest first, across the year boundary",
    },
    {
      from: "2026-04",
      to: "2026-03",
      expected: [],
      reason: "BVA: nothing due yet",
    },
  ])("$reason", ({ from, to, expected }) => {
    expect(monthsFrom(from, to)).toEqual(expected)
  })
})

describe("a finalized delivery's amount", () => {
  it("is its points at the month's stored DKK per point, rounded down to DKK 0.01", () => {
    // A DKK 100.00 pool over 300 points: 0.3333… per point.
    expect(
      calculateFinalizedDeliveryAmount("0.33333333333333333333", "100"),
    ).toBe("33.33")
    expect(
      calculateFinalizedDeliveryAmount("0.33333333333333333333", "300"),
    ).toBe("99.99")
    expect(calculateFinalizedDeliveryAmount("0.0074", "200")).toBe("1.48")
  })

  it("is DKK 0.00 below one øre and none without a pool or points", () => {
    expect(calculateFinalizedDeliveryAmount("0.00001", "1")).toBe("0")
    expect(calculateFinalizedDeliveryAmount(null, "76")).toBeNull()
    expect(calculateFinalizedDeliveryAmount("0.5", "0")).toBeNull()
  })
})
