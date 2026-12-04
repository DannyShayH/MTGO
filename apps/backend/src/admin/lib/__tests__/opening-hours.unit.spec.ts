import {
  availabilityLabel,
  copenhagenWeekday,
  historyActorLabel,
  nextChangeLabel,
  openingHoursWeek,
} from "../opening-hours"

describe("The week of opening hours operators read in Admin", () => {
  it("lists all seven days from Monday, closed days included", () => {
    expect(openingHoursWeek([])).toEqual([
      { day: "Monday", hours: "Closed" },
      { day: "Tuesday", hours: "Closed" },
      { day: "Wednesday", hours: "Closed" },
      { day: "Thursday", hours: "Closed" },
      { day: "Friday", hours: "Closed" },
      { day: "Saturday", hours: "Closed" },
      { day: "Sunday", hours: "Closed" },
    ])
  })

  it.each([
    {
      periods: [
        { weekday: 2, opens_at: 1020, closes_at: 1320 },
        { weekday: 2, opens_at: 660, closes_at: 840 },
      ],
      day: 2,
      expected: { day: "Tuesday", hours: "11:00–14:00, 17:00–22:00" },
      reason: "EP: two periods of a day, in time order",
    },
    {
      periods: [{ weekday: 7, opens_at: 1065, closes_at: 75 }],
      day: 7,
      expected: { day: "Sunday", hours: "17:45–01:15 (next day)" },
      reason:
        "EP: a period past midnight stays under the day it starts and says so",
    },
    {
      periods: [{ weekday: 7, opens_at: 1065, closes_at: 75 }],
      day: 1,
      expected: { day: "Monday", hours: "Closed" },
      reason: "EP: the next day does not get the past-midnight period",
    },
    {
      periods: [{ weekday: 3, opens_at: 0, closes_at: 1425 }],
      day: 3,
      expected: { day: "Wednesday", hours: "00:00–23:45" },
      reason: "BVA: the first and last times of a day",
    },
  ])(
    "shows each day's periods in 24-hour Copenhagen time: $reason",
    ({ periods, day, expected }) => {
      expect(openingHoursWeek(periods)[day - 1]).toEqual(expected)
    },
  )
})

describe("The actor operators read on a History entry", () => {
  it.each([
    {
      entry: {
        actor_type: "opening_hours",
        actor_id: "res_01",
        actor_name: "Opening hours",
      },
      expected: "Opening hours",
      reason:
        "EP: a scheduled opening or closing is named after the opening hours (#275)",
    },
    {
      entry: {
        actor_type: "restaurant_staff",
        actor_id: "rstf_01",
        actor_name: "Mette Jensen",
      },
      expected: "Mette Jensen",
      reason: "EP: a person is named by the name recorded at the time",
    },
  ])("names who made the change: $reason", ({ entry, expected }) => {
    expect(historyActorLabel(entry)).toBe(expected)
  })
})

describe("When the opening hours next change a Restaurant, as operators read it", () => {
  // Friday 4 December 2026, 09:19 in Copenhagen (UTC+1).
  const now = new Date("2026-12-04T08:19:00Z")

  it.each([
    {
      change: { kind: "open" as const, at: "2026-12-04T10:00:00Z" },
      expected: "opens today at 11:00",
      reason: "EP: later the same Copenhagen day",
    },
    {
      change: { kind: "closed" as const, at: "2026-12-05T01:00:00Z" },
      expected: "closes tomorrow at 02:00",
      reason: "EP: past midnight is tomorrow",
    },
    {
      change: { kind: "open" as const, at: "2026-12-07T10:00:00Z" },
      expected: "opens Monday at 11:00",
      reason: "EP: a later day by its weekday",
    },
    {
      change: { kind: "closed" as const, at: "2026-12-04T22:59:00Z" },
      expected: "closes today at 23:59",
      reason: "BVA: the last minute of today",
    },
    {
      change: { kind: "open" as const, at: "2026-12-04T23:00:00Z" },
      expected: "opens tomorrow at 00:00",
      reason:
        "BVA: Copenhagen midnight starts tomorrow, though UTC is still today",
    },
  ])("names the day and Copenhagen time: $reason", ({ change, expected }) => {
    expect(nextChangeLabel(change, now)).toBe(expected)
  })

  it("counts the day after a 25-hour DST day as tomorrow", () => {
    // Sunday 25 October 2026 is 25 hours long in Copenhagen.
    expect(
      nextChangeLabel(
        { kind: "open", at: "2026-10-26T10:00:00Z" },
        new Date("2026-10-25T00:30:00Z"),
      ),
    ).toBe("opens tomorrow at 11:00")
  })

  it.each([
    {
      restaurant: { is_open: false },
      expected: "Closed",
      reason: "no scheduled change",
    },
    {
      restaurant: {
        is_open: false,
        next_change: { kind: "open" as const, at: "2026-12-04T10:00:00Z" },
      },
      expected: "Closed · opens today at 11:00",
      reason: "closed until the hours open it",
    },
    {
      restaurant: {
        is_open: true,
        next_change: { kind: "closed" as const, at: "2026-12-04T21:00:00Z" },
      },
      expected: "Open · closes today at 22:00",
      reason: "open until the hours close it",
    },
  ])(
    "shows availability with the next change: $reason",
    ({ restaurant, expected }) => {
      expect(availabilityLabel(restaurant, now)).toBe(expected)
    },
  )

  it.each([
    { now: "2026-12-04T08:19:00Z", expected: 5, reason: "Friday" },
    {
      now: "2026-12-06T23:30:00Z",
      expected: 1,
      reason: "Monday in Copenhagen, Sunday in UTC",
    },
  ])(
    "knows today's ISO weekday in Copenhagen: $reason",
    ({ now, expected }) => {
      expect(copenhagenWeekday(new Date(now))).toBe(expected)
    },
  )
})
