import {
  busyHoursFigure,
  hourWindow,
  last24Hours,
  ordersPerHourFigure,
  placementsFigure,
  placementsPerDayFigure,
  previousFourWeeks,
  previousRange,
  previousSevenDays,
  type OperationsRange,
} from "../volume"

describe("The last 24 hours", () => {
  it.each([
    {
      now: "2026-11-28T13:00:00.000Z",
      starts_at: "2026-11-27T13:00:00.000Z",
      reason:
        "BVA: at 14:00 it starts at 14:00 yesterday, so 13:30 is out and 14:30 in",
    },
    {
      now: "2026-11-28T13:00:00.001Z",
      starts_at: "2026-11-27T13:00:00.001Z",
      reason: "BVA: one millisecond later the start moves with now",
    },
    {
      now: "2026-10-25T12:00:00.000Z",
      starts_at: "2026-10-24T12:00:00.000Z",
      reason: "EP: 24 real hours across the night the clocks go back",
    },
  ])("$reason", ({ now, starts_at }) => {
    expect(last24Hours(new Date(now))).toEqual({ starts_at, ends_at: now })
  })
})

describe("Placements in the last 24 hours", () => {
  it("states 40 placed with 3 cancelled: 2 Customer, 1 Restaurant rejected, and keeps them in the volume", () => {
    const period = last24Hours(new Date("2026-11-28T13:00:00.000Z"))
    expect(
      placementsFigure(
        [
          { outcome: "delivered", count: 30 },
          { outcome: "open", count: 6 },
          { outcome: "not_delivered", count: 1 },
          { outcome: "customer_cancelled", count: 2 },
          { outcome: "restaurant_rejected", count: 1 },
        ],
        period,
      ),
    ).toEqual({
      period,
      total: 40,
      cancelled: {
        total: 3,
        categories: [
          { category: "restaurant_rejected", count: 1 },
          { category: "acceptance_timeout", count: 0 },
          { category: "customer_cancelled", count: 2 },
          { category: "unassigned_timeout", count: 0 },
          { category: "operator_cancelled", count: 0 },
        ],
      },
      exclusions: [],
    })
  })

  it("states zero placed and zero cancelled when nothing was placed", () => {
    const period = last24Hours(new Date("2026-11-28T13:00:00.000Z"))
    const figure = placementsFigure([], period)
    expect(figure.total).toBe(0)
    expect(figure.cancelled.total).toBe(0)
  })
})

describe("Orders per hour", () => {
  const labels = (now: Date) =>
    ordersPerHourFigure([], now).hours.map(
      ({ local_time, utc_offset }) => `${local_time}${utc_offset}`,
    )

  it("covers the 24 Copenhagen clock hours ending with the current hour", () => {
    // 14:20 in Copenhagen.
    const now = new Date("2026-11-28T13:20:00.000Z")
    expect(hourWindow(now)).toEqual({
      starts_at: "2026-11-27T14:00:00.000Z",
      ends_at: "2026-11-28T13:20:00.000Z",
    })
    const { hours } = ordersPerHourFigure([], now)
    expect(hours).toHaveLength(24)
    expect(hours[0]).toMatchObject({ local_time: "15:00", is_current: false })
    expect(hours[23]).toMatchObject({
      starts_at: "2026-11-28T13:00:00.000Z",
      local_time: "14:00",
      utc_offset: "+01:00",
    })
  })

  it("at 14:20 shows 6 placements in the 14:00 hour so far and 0 in the empty 04:00 hour", () => {
    const now = new Date("2026-11-28T13:20:00.000Z")
    const figure = ordersPerHourFigure(
      [
        { starts_at: "2026-11-28T13:00:00.000Z", count: 6 },
        { starts_at: "2026-11-28T08:00:00.000Z", count: 2 },
      ],
      now,
    )
    const hour = (local_time: string) =>
      figure.hours.find((entry) => entry.local_time === local_time)
    expect(hour("14:00")).toMatchObject({ count: 6, is_current: true })
    expect(hour("04:00")).toMatchObject({ count: 0, is_current: false })
    expect(hour("09:00")).toMatchObject({ count: 2 })
    expect(figure.hours.filter(({ is_current }) => is_current)).toHaveLength(1)
    expect(figure.total).toBe(8)
    expect(figure.period).toEqual(hourWindow(now))
  })

  it("counts the current hour so far even exactly on the hour", () => {
    const now = new Date("2026-11-28T13:00:00.000Z")
    const { hours } = ordersPerHourFigure([], now)
    expect(hours[23]).toMatchObject({ local_time: "14:00", is_current: true })
    expect(hours[0].local_time).toBe("15:00")
  })

  it("shows the 02:00 hour twice, as +02:00 and +01:00, on the night of 25 October 2026", () => {
    // 10:20 in Copenhagen (+01:00), after the clocks went back.
    const hours = labels(new Date("2026-10-25T09:20:00.000Z"))
    expect(hours).toHaveLength(24)
    expect(hours.filter((label) => label.startsWith("02:00"))).toEqual([
      "02:00+02:00",
      "02:00+01:00",
    ])
    expect(hours[0]).toBe("12:00+02:00")
    expect(hours[23]).toBe("10:00+01:00")
  })

  it("has no 02:00 hour on 29 March 2026, when the clocks go forward", () => {
    // 12:00 in Copenhagen (+02:00).
    const hours = labels(new Date("2026-03-29T10:00:00.000Z"))
    expect(hours).toHaveLength(24)
    expect(hours.some((label) => label.startsWith("02:00"))).toBe(false)
    const one = hours.indexOf("01:00+01:00")
    expect(hours[one + 1]).toBe("03:00+02:00")
  })
})

describe("Placements per day over the previous seven complete days", () => {
  it.each([
    {
      now: "2026-10-28T08:00:00.000Z",
      starts_at: "2026-10-20T22:00:00.000Z",
      ends_at: "2026-10-27T23:00:00.000Z",
      first: "2026-10-21",
      last: "2026-10-27",
      reason:
        "EP: a week holding the 25-hour 25 October, starting at +02:00 and ending at +01:00",
    },
    {
      now: "2026-11-27T23:00:00.000Z",
      starts_at: "2026-11-20T23:00:00.000Z",
      ends_at: "2026-11-27T23:00:00.000Z",
      first: "2026-11-21",
      last: "2026-11-27",
      reason: "BVA: at the first second of 28 November, today is left out",
    },
    {
      now: "2026-11-27T22:59:59.999Z",
      starts_at: "2026-11-19T23:00:00.000Z",
      ends_at: "2026-11-26T23:00:00.000Z",
      first: "2026-11-20",
      last: "2026-11-26",
      reason: "BVA: at the last moment of 27 November, it is still today",
    },
    {
      now: "2026-04-05T10:00:00.000Z",
      starts_at: "2026-03-28T23:00:00.000Z",
      ends_at: "2026-04-04T22:00:00.000Z",
      first: "2026-03-29",
      last: "2026-04-04",
      reason: "EP: a week starting on the 23-hour 29 March",
    },
  ])("$reason", ({ now, starts_at, ends_at, first, last }) => {
    const period = previousSevenDays(new Date(now))
    expect(period).toMatchObject({ starts_at, ends_at })
    expect(period.dates).toHaveLength(7)
    expect([period.dates[0], period.dates[6]]).toEqual([first, last])
  })

  it("averages 210 placements, a day without any and the 25-hour day included, as 30.0 a day", () => {
    const now = new Date("2026-10-28T08:00:00.000Z")
    const figure = placementsPerDayFigure(
      [
        { starts_on: "2026-10-21", count: 40 },
        { starts_on: "2026-10-22", count: 30 },
        { starts_on: "2026-10-23", count: 35 },
        { starts_on: "2026-10-24", count: 45 },
        { starts_on: "2026-10-25", count: 25 },
        { starts_on: "2026-10-27", count: 35 },
      ],
      now,
    )
    expect(figure.range).toBe("7_days")
    expect(figure.unit).toBe("day")
    expect(figure.total).toBe(210)
    expect(figure.average_per_period).toBe(30)
    expect(figure.periods).toHaveLength(7)
    expect(figure.periods[5]).toEqual({
      starts_on: "2026-10-26",
      ends_on: "2026-10-26",
      iso_week: null,
      count: 0,
    })
    const { starts_at, ends_at } = previousSevenDays(now)
    expect(figure.period).toEqual({ starts_at, ends_at })
    expect(figure.exclusions).toEqual([])
  })

  it("divides by seven, rounding to one decimal", () => {
    const figure = placementsPerDayFigure(
      [{ starts_on: "2026-11-27", count: 10 }],
      new Date("2026-11-28T13:00:00.000Z"),
    )
    expect(figure.average_per_period).toBe(1.4)
  })
})

describe("Placements over a longer range (#267)", () => {
  it("averages 600 placements over 30 days as 20.0 a day, days without Orders as 0", () => {
    const now = new Date("2026-11-10T10:00:00.000Z")
    const figure = placementsPerDayFigure(
      [
        { starts_on: "2026-10-11", count: 300 },
        { starts_on: "2026-10-25", count: 200 },
        { starts_on: "2026-11-09", count: 100 },
      ],
      now,
      "30_days",
    )
    expect(figure).toMatchObject({
      range: "30_days",
      unit: "day",
      period: {
        starts_at: "2026-10-10T22:00:00.000Z",
        ends_at: "2026-11-09T23:00:00.000Z",
      },
      total: 600,
      average_per_period: 20,
    })
    expect(figure.periods).toHaveLength(30)
    expect(figure.periods[1]).toMatchObject({
      starts_on: "2026-10-12",
      count: 0,
    })
  })

  it("counts 12 ISO weeks, week 53 of 2026 as one week across the year end", () => {
    const figure = placementsPerDayFigure(
      [{ starts_on: "2026-12-28", count: 24 }],
      new Date("2027-01-06T10:00:00.000Z"),
      "12_weeks",
    )
    expect(figure.unit).toBe("week")
    expect(figure.periods.at(-1)).toEqual({
      starts_on: "2026-12-28",
      ends_on: "2027-01-03",
      iso_week: "2026-W53",
      count: 24,
    })
    expect(figure.average_per_period).toBe(2)
  })

  it("averages 3,650 placements over 12 months as 304.2 a month", () => {
    const counts = [310, 300, 310, 310, 280, 310, 300, 310, 300, 310, 310, 300]
    const figure = placementsPerDayFigure(
      previousRange(
        new Date("2026-11-28T13:00:00.000Z"),
        "12_months",
      ).periods.map(({ starts_on }, index) => ({
        starts_on,
        count: counts[index],
      })),
      new Date("2026-11-28T13:00:00.000Z"),
      "12_months",
    )
    expect(figure.unit).toBe("month")
    expect(figure.total).toBe(3650)
    expect(figure.average_per_period).toBe(304.2)
    expect(figure.periods.map(({ count }) => count)).toEqual(counts)
  })
})

describe("A range of complete Copenhagen periods (#267)", () => {
  const firstAndLast = (now: string, range: OperationsRange) => {
    const { periods, ...rest } = previousRange(new Date(now), range)
    return {
      ...rest,
      count: periods.length,
      first: periods[0],
      last: periods.at(-1),
    }
  }

  it("EP: seven days is the previous seven complete days, as before", () => {
    const now = new Date("2026-11-28T13:00:00.000Z")
    const range = previousRange(now, "7_days")
    const { dates, ...week } = previousSevenDays(now)
    expect(range).toMatchObject({ range: "7_days", unit: "day", ...week })
    expect(range.periods.map(({ starts_on }) => starts_on)).toEqual(dates)
  })

  it("EP: 30 days holds the 25-hour 25 October as one day", () => {
    expect(firstAndLast("2026-11-10T10:00:00.000Z", "30_days")).toEqual({
      range: "30_days",
      unit: "day",
      starts_at: "2026-10-10T22:00:00.000Z",
      ends_at: "2026-11-09T23:00:00.000Z",
      count: 30,
      first: { starts_on: "2026-10-11", ends_on: "2026-10-11", iso_week: null },
      last: { starts_on: "2026-11-09", ends_on: "2026-11-09", iso_week: null },
    })
    const days = previousRange(new Date("2026-11-10T10:00:00.000Z"), "30_days")
    expect(
      days.periods.filter(({ starts_on }) => starts_on === "2026-10-25"),
    ).toHaveLength(1)
  })

  it.each([
    {
      now: "2026-11-30T10:00:00.000Z",
      reason: "EP: on a Monday the current week starts today",
      starts_at: "2026-09-06T22:00:00.000Z",
      ends_at: "2026-11-29T23:00:00.000Z",
      first: {
        starts_on: "2026-09-07",
        ends_on: "2026-09-13",
        iso_week: "2026-W37",
      },
      last: {
        starts_on: "2026-11-23",
        ends_on: "2026-11-29",
        iso_week: "2026-W48",
      },
    },
    {
      now: "2026-11-29T22:59:59.999Z",
      reason:
        "BVA: at the last moment of Sunday the current week is still running",
      starts_at: "2026-08-30T22:00:00.000Z",
      ends_at: "2026-11-22T23:00:00.000Z",
      first: {
        starts_on: "2026-08-31",
        ends_on: "2026-09-06",
        iso_week: "2026-W36",
      },
      last: {
        starts_on: "2026-11-16",
        ends_on: "2026-11-22",
        iso_week: "2026-W47",
      },
    },
    {
      now: "2027-01-06T10:00:00.000Z",
      reason:
        "EP: ISO week 53 of 2026 runs 28 December to 3 January as one week",
      starts_at: "2026-10-11T22:00:00.000Z",
      ends_at: "2027-01-03T23:00:00.000Z",
      first: {
        starts_on: "2026-10-12",
        ends_on: "2026-10-18",
        iso_week: "2026-W42",
      },
      last: {
        starts_on: "2026-12-28",
        ends_on: "2027-01-03",
        iso_week: "2026-W53",
      },
    },
  ])("$reason", ({ now, starts_at, ends_at, first, last }) => {
    expect(firstAndLast(now, "12_weeks")).toEqual({
      range: "12_weeks",
      unit: "week",
      starts_at,
      ends_at,
      count: 12,
      first,
      last,
    })
  })

  it("EP: a week holding a clock change counts once, from Monday 00:00", () => {
    const { periods } = previousRange(
      new Date("2026-11-10T10:00:00.000Z"),
      "12_weeks",
    )
    // 25 October 2026 is the Sunday of ISO week 43.
    expect(periods.filter(({ iso_week }) => iso_week === "2026-W43")).toEqual([
      { starts_on: "2026-10-19", ends_on: "2026-10-25", iso_week: "2026-W43" },
    ])
  })

  it.each([
    {
      now: "2026-11-28T13:00:00.000Z",
      reason: "EP: the 12 months before the current one, February as one month",
      starts_at: "2025-10-31T23:00:00.000Z",
      ends_at: "2026-10-31T23:00:00.000Z",
      first: { starts_on: "2025-11-01", ends_on: "2025-11-30", iso_week: null },
      last: { starts_on: "2026-10-01", ends_on: "2026-10-31", iso_week: null },
    },
    {
      now: "2026-12-31T23:00:00.000Z",
      reason: "BVA: at the first moment of 2027 December 2026 is complete",
      starts_at: "2025-12-31T23:00:00.000Z",
      ends_at: "2026-12-31T23:00:00.000Z",
      first: { starts_on: "2026-01-01", ends_on: "2026-01-31", iso_week: null },
      last: { starts_on: "2026-12-01", ends_on: "2026-12-31", iso_week: null },
    },
  ])("$reason", ({ now, starts_at, ends_at, first, last }) => {
    const months = firstAndLast(now, "12_months")
    expect(months).toEqual({
      range: "12_months",
      unit: "month",
      starts_at,
      ends_at,
      count: 12,
      first,
      last,
    })
  })

  it("EP: February 2026 is one month of 28 days", () => {
    const { periods } = previousRange(
      new Date("2026-11-28T13:00:00.000Z"),
      "12_months",
    )
    expect(periods.find(({ starts_on }) => starts_on === "2026-02-01")).toEqual(
      { starts_on: "2026-02-01", ends_on: "2026-02-28", iso_week: null },
    )
  })
})

describe("Busy hours (#269)", () => {
  // Thursday 26 November 2026, in ISO week 48.
  const now = new Date("2026-11-26T12:00:00.000Z")
  const cell = (
    figure: ReturnType<typeof busyHoursFigure>,
    weekday: number,
    hour: number,
  ) => figure.days[weekday - 1].hours[hour]

  it("covers the four complete ISO weeks before the current one, Monday 00:00 to Monday 00:00 Copenhagen time", () => {
    const weeks = previousFourWeeks(now)
    expect(weeks).toMatchObject({
      unit: "week",
      // Monday 26 October 00:00 (+01:00) to Monday 23 November 00:00.
      starts_at: "2026-10-25T23:00:00.000Z",
      ends_at: "2026-11-22T23:00:00.000Z",
    })
    expect(weeks.periods.map(({ iso_week }) => iso_week)).toEqual([
      "2026-W44",
      "2026-W45",
      "2026-W46",
      "2026-W47",
    ])
  })

  it.each([
    {
      now: "2026-11-22T22:59:59.999Z",
      ends_at: "2026-11-15T23:00:00.000Z",
      reason:
        "BVA: on Sunday 23:59 the week has not ended, so it is still the current one",
    },
    {
      now: "2026-11-22T23:00:00.000Z",
      ends_at: "2026-11-22T23:00:00.000Z",
      reason: "BVA: from Monday 00:00 the week just ended counts",
    },
    {
      now: "2026-03-30T12:00:00.000Z",
      ends_at: "2026-03-29T22:00:00.000Z",
      reason:
        "EP: a week ending after the clocks go forward ends at Monday 00:00 +02:00",
    },
  ])("$reason", ({ now, ends_at }) => {
    expect(previousFourWeeks(new Date(now)).ends_at).toBe(ends_at)
  })

  it("reads 8 Orders placed on four Fridays between 18:00 and 19:00 as 2.0, and an hour without Orders as 0.0", () => {
    const figure = busyHoursFigure([{ weekday: 5, hour: 18, count: 8 }], now)
    expect(cell(figure, 5, 18)).toEqual({
      hour: 18,
      local_time: "18:00",
      average: 2,
    })
    expect(cell(figure, 5, 19).average).toBe(0)
    expect(cell(figure, 1, 0).average).toBe(0)
    expect(figure.total).toBe(8)
  })

  it("gives 168 averages, Monday to Sunday and 00:00 to 23:00", () => {
    const figure = busyHoursFigure([], now)
    expect(figure.days.map(({ weekday }) => weekday)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ])
    for (const day of figure.days)
      expect(day.hours.map(({ local_time }) => local_time)).toEqual(
        Array.from(
          { length: 24 },
          (_, hour) => `${String(hour).padStart(2, "0")}:00`,
        ),
      )
    expect(figure.days.flatMap(({ hours }) => hours)).toHaveLength(168)
  })

  // The clock changes themselves are folded in the database query; the
  // HTTP tests place Orders on both nights. These rows check the division.
  it.each([
    {
      count: 3,
      average: 0.8,
      reason: "EP: 3 Orders over 4 weeks round to one decimal",
    },
    {
      count: 2,
      average: 0.5,
      reason:
        "EP: 2 Orders, as both 02:00 hours of a night the clocks go back give, still divide by 4",
    },
    {
      count: 1,
      average: 0.3,
      reason:
        "EP: 1 Order, as a week whose Sunday has no 02:00 leaves, still divides by 4",
    },
  ])("$reason", ({ count, average }) => {
    const figure = busyHoursFigure([{ weekday: 7, hour: 2, count }], now)
    expect(cell(figure, 7, 2).average).toBe(average)
  })

  it.each([
    {
      rows: [
        { weekday: 5, hour: 18, count: 57 },
        { weekday: 3, hour: 12, count: 57 },
        { weekday: 3, hour: 11, count: 12 },
      ],
      busiest: { weekday: 3, local_time: "12:00", average: 14.3 },
      reason: "EP: on a tie the earlier weekday wins",
    },
    {
      rows: [
        { weekday: 2, hour: 19, count: 8 },
        { weekday: 2, hour: 9, count: 8 },
      ],
      busiest: { weekday: 2, local_time: "09:00", average: 2 },
      reason: "EP: on a tie within one weekday the earlier hour wins",
    },
    {
      rows: [
        { weekday: 1, hour: 0, count: 1 },
        { weekday: 7, hour: 23, count: 2 },
      ],
      busiest: { weekday: 7, local_time: "23:00", average: 0.5 },
      reason: "BVA: one more Order makes the last hour of the week the busiest",
    },
  ])("$reason", ({ rows, busiest }) => {
    expect(busyHoursFigure(rows, now).busiest).toEqual(busiest)
  })

  it("names no busiest hour without Orders", () => {
    expect(busyHoursFigure([], now).busiest).toBeNull()
  })
})
