import { historyActorLabel, openingHoursWeek } from "../opening-hours"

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
      expected: { day: "Sunday", hours: "17:45–01:15" },
      reason: "EP: a period past midnight stays under the day it starts",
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
