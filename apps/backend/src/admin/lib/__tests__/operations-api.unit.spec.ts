import {
  inCauseOrder,
  formatRate,
  formatRating,
  exclusionSummary,
  changeSummary,
  formatDuration,
  hourLabels,
  peakHour,
  scopeWording,
  rangeFromAddress,
  rangeWording,
  periodLabel,
  periodTick,
  periodSpan,
  busiestText,
  busyWeeksSpan,
  formatAverage,
} from "../operations-api"

const none = [
  "restaurant_rejected",
  "acceptance_timeout",
  "customer_cancelled",
  "unassigned_timeout",
  "operator_cancelled",
] as const

describe("The order of causes (#263)", () => {
  it("lists cancellations Customer first, then Restaurant, then MTOGO, as the Unfulfilled chart does", () => {
    expect(
      inCauseOrder(none.map((category) => ({ category }))).map(
        ({ category }) => category,
      ),
    ).toEqual([
      "customer_cancelled",
      "restaurant_rejected",
      "acceptance_timeout",
      "unassigned_timeout",
      "operator_cancelled",
    ])
  })
})

describe("Hour labels", () => {
  const hour = (
    local_time: string,
    utc_offset: string,
    is_current = false,
  ) => ({
    starts_at: "",
    local_time,
    utc_offset,
    is_current,
    count: 0,
  })

  it("names the repeated 02:00 hour by its UTC offset and the current hour so far", () => {
    expect(
      hourLabels([
        hour("01:00", "+02:00"),
        hour("02:00", "+02:00"),
        hour("02:00", "+01:00"),
        hour("03:00", "+01:00", true),
      ]),
    ).toEqual(["01:00", "02:00 (+02:00)", "02:00 (+01:00)", "03:00 (so far)"])
  })

  it("keeps the offset on a repeated hour that is the current one", () => {
    expect(
      hourLabels([hour("02:00", "+02:00"), hour("02:00", "+01:00", true)]),
    ).toEqual(["02:00 (+02:00)", "02:00 (+01:00, so far)"])
  })
})

describe("The peak hour", () => {
  const hour = (local_time: string, count: number, utc_offset = "+01:00") => ({
    starts_at: "",
    local_time,
    utc_offset,
    is_current: false,
    count,
  })

  it.each([
    {
      hours: [hour("12:00", 2), hour("13:00", 6), hour("14:00", 3)],
      expected: { label: "13:00", count: 6 },
      reason: "EP: the hour with the most placements",
    },
    {
      hours: [hour("12:00", 4), hour("13:00", 4)],
      expected: { label: "12:00", count: 4 },
      reason: "BVA: a tie names the earlier hour",
    },
    {
      hours: [hour("02:00", 1, "+02:00"), hour("02:00", 3, "+01:00")],
      expected: { label: "02:00 (+01:00)", count: 3 },
      reason: "EP: a repeated hour keeps its UTC offset",
    },
    {
      hours: [hour("12:00", 0), hour("13:00", 0)],
      expected: null,
      reason: "BVA: no placements has no peak",
    },
  ])("$reason", ({ hours, expected }) => {
    expect(peakHour(hours)).toEqual(expected)
  })
})

describe("Time measure wording (#262)", () => {
  it('reads "1 excluded: no placement time" for one legacy Order', () => {
    expect(
      exclusionSummary([
        { reason: "no_placement_time", count: 1 },
        { reason: "no_handover_time", count: 0 },
      ]),
    ).toBe("1 excluded: no placement time")
  })

  it("names each reason with its count, largest first, when there are several", () => {
    expect(
      exclusionSummary([
        { reason: "no_placement_time", count: 1 },
        { reason: "no_handover_time", count: 2 },
      ]),
    ).toBe("3 excluded: 2 no handover time, 1 no placement time")
  })

  it('reads "1 excluded: scheduled for later" for one Scheduled Order (#304)', () => {
    expect(
      exclusionSummary([
        { reason: "no_placement_time", count: 0 },
        { reason: "no_handover_time", count: 0 },
        { reason: "scheduled_order", count: 1 },
      ]),
    ).toBe("1 excluded: scheduled for later")
  })

  it('reads "None excluded" when every Order is included', () => {
    expect(exclusionSummary([{ reason: "no_pickup_time", count: 0 }])).toBe(
      "None excluded",
    )
  })

  it.each([
    { seconds: 3180, shown: "53 min", reason: "EP: under an hour in minutes" },
    {
      seconds: 3174,
      shown: "53 min",
      reason: "BVA: 52.9 minutes rounds to 53",
    },
    {
      seconds: 3570,
      shown: "1 h",
      reason: "BVA: 59.5 minutes rounds up to the hour",
    },
    {
      seconds: 7356,
      shown: "2 h 3 min",
      reason: "EP: 122.6 minutes as hours and minutes",
    },
    {
      seconds: 7200,
      shown: "2 h",
      reason: "BVA: whole hours drop the minutes",
    },
    { seconds: 0, shown: "0 min", reason: "BVA: a real zero average" },
    { seconds: null, shown: null, reason: "EP: no average is not zero" },
  ])("shows a duration: $reason", ({ seconds, shown }) => {
    expect(formatDuration(seconds)).toBe(shown)
  })

  it.each([
    {
      percent: -19,
      previous: 2600,
      text: "19% faster than the 7-day average of 43 min",
      tone: "faster",
      reason: "EP: shorter is faster",
    },
    {
      percent: 12,
      previous: 2600,
      text: "12% slower than the 7-day average of 43 min",
      tone: "slower",
      reason: "EP: longer is slower",
    },
    {
      percent: 0,
      previous: 2600,
      text: "Same as the 7-day average of 43 min",
      tone: "same",
      reason: "BVA: no change",
    },
    {
      percent: null,
      previous: null,
      text: "No previous 7 days to compare with",
      tone: "none",
      reason: "EP: nothing to compare",
    },
  ])(
    "compares with the previous 7 days: $reason",
    ({ percent, previous, text, tone }) => {
      expect(changeSummary(percent, previous)).toEqual({ text, tone })
    },
  )
})

describe("The Unfulfilled Order rate (#263)", () => {
  it.each([
    { percent: 10, text: "10%", reason: "EP: 3 of 30 reads 10%, no decimal" },
    { percent: 66.7, text: "66.7%", reason: "EP: one decimal is kept" },
    { percent: 0, text: "0%", reason: "BVA: none unfulfilled is a real 0%" },
    { percent: null, text: null, reason: "EP: nothing ended has no rate" },
  ])("$reason", ({ percent, text }) => {
    expect(formatRate(percent)).toBe(text)
  })
})

describe("The Customer rating (#263)", () => {
  it.each([
    {
      average: 4,
      text: "4.0",
      reason: "EP: a whole average keeps one decimal",
    },
    { average: 3.5, text: "3.5", reason: "EP: one decimal" },
    {
      average: null,
      text: null,
      reason: "EP: no ratings has no average, never 0",
    },
  ])("$reason", ({ average, text }) => {
    expect(formatRating(average)).toBe(text)
  })
})

describe("Naming the Restaurants the figures describe (#264)", () => {
  it("EP: no choice names all Restaurants", () => {
    expect(scopeWording(null)).toEqual({
      label: "All Restaurants",
      across: "across all Restaurants",
    })
  })

  it("EP: a chosen Restaurant is named as it is called", () => {
    expect(scopeWording("Scarpetta")).toEqual({
      label: "Scarpetta",
      across: "at Scarpetta",
    })
  })
})

describe("The range of complete periods (#267)", () => {
  it.each([
    [null, "7_days"],
    ["30_days", "30_days"],
    ["12_weeks", "12_weeks"],
    ["12_months", "12_months"],
    ["2_years", "7_days"],
    ["", "7_days"],
  ])("reads %p from the address as %p", (value, range) => {
    expect(rangeFromAddress(value)).toBe(range)
  })

  it("names each range, its unit and how its average divides", () => {
    expect(rangeWording("7_days")).toEqual({
      label: "7 days",
      title: "Previous 7 days",
      unit: "day",
      per: "per day",
      perCopenhagen: "per Copenhagen day",
      each: "a day",
      count: 7,
      total: "Seven days",
      averageName: "seven-day average",
      complete: "complete days",
    })
    expect(rangeWording("12_weeks")).toMatchObject({
      title: "Previous 12 weeks",
      per: "per week",
      each: "a week",
      count: 12,
      complete: "complete ISO weeks",
    })
    expect(rangeWording("12_months")).toMatchObject({
      per: "per month",
      each: "a month",
      complete: "complete months",
    })
  })

  const day = { starts_on: "2026-10-25", ends_on: "2026-10-25", iso_week: null }
  const week53 = {
    starts_on: "2026-12-28",
    ends_on: "2027-01-03",
    iso_week: "2026-W53",
  }
  const february = {
    starts_on: "2026-02-01",
    ends_on: "2026-02-28",
    iso_week: null,
  }

  it("names a period in full for the table: a day, an ISO week with its dates, a month", () => {
    expect(periodLabel(day, "day")).toBe("Sun 25 Oct")
    expect(periodLabel(week53, "week")).toBe(
      "Week 53, 28 Dec 2026 – 3 Jan 2027",
    )
    expect(periodLabel(february, "month")).toBe("February 2026")
  })

  it("names a period briefly for the heading's first and last period", () => {
    expect(periodSpan(day, "day")).toBe("Sun 25 Oct")
    expect(periodSpan(week53, "week")).toBe("week 53, 2026")
    expect(periodSpan(february, "month")).toBe("Feb 2026")
  })

  it("gives each bar a short tick and a note: weekday, day of month, week or month", () => {
    expect(periodTick(day, "day", 7)).toEqual({
      tick: "Sun",
      notes: ["25 Oct"],
    })
    expect(periodTick(day, "day", 30)).toEqual({ tick: "25", notes: ["Oct"] })
    expect(periodTick(week53, "week", 12)).toEqual({
      tick: "W53",
      notes: ["28 Dec"],
    })
    expect(periodTick(february, "month", 12)).toEqual({
      tick: "Feb",
      notes: ["2026"],
    })
  })
})

describe("Busy hours wording (#269)", () => {
  const week = (iso_week: string) => ({
    starts_on: "2026-01-01",
    ends_on: "2026-01-07",
    iso_week,
  })

  it("names the busiest weekday and hour, or says there were no Orders", () => {
    expect(
      busiestText({ weekday: 5, local_time: "18:00", average: 14.2 }),
    ).toBe("Busiest: Fri 18:00, 14.2 Orders on average")
    expect(busiestText(null)).toBe("No Orders in these 4 weeks")
  })

  it.each([
    {
      weeks: ["2026-W44", "2026-W45", "2026-W46", "2026-W47"],
      span: "week 44 – week 47, 2026",
      reason: "EP: four weeks of one year name the year once",
    },
    {
      weeks: ["2026-W51", "2026-W52", "2026-W53", "2027-W01"],
      span: "week 51, 2026 – week 1, 2027",
      reason: "EP: across a year end both years are named",
    },
  ])("$reason", ({ weeks, span }) => {
    expect(busyWeeksSpan(weeks.map(week))).toBe(span)
  })

  it("writes an hour without Orders as 0.0", () => {
    expect(formatAverage(0)).toBe("0.0")
    expect(formatAverage(2)).toBe("2.0")
  })
})
