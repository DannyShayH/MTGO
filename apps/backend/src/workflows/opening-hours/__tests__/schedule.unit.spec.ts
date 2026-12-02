import {
  changeByHandInForce,
  copenhagenLocalInstant,
  decideSavedHoursChange,
  decideScheduledChange,
  latestBoundaryAtOrBefore,
  nextChangeAfter,
  nextChangeOf,
  nextOpeningAfter,
  scheduledStateAt,
} from "../schedule"

/** Tuesday 11:00–14:00 and 17:00–22:00, the discovery's lunch-and-dinner example. */
const TUESDAY_SPLIT = [
  { weekday: 2, opens_at: 660, closes_at: 840 },
  { weekday: 2, opens_at: 1020, closes_at: 1320 },
]
/** Friday 17:00 to Saturday 02:00, written under Friday. */
const FRIDAY_NIGHT = [{ weekday: 5, opens_at: 1020, closes_at: 120 }]
/** Monday evening running into a Tuesday period that starts at midnight. */
const BACK_TO_BACK = [
  { weekday: 1, opens_at: 1020, closes_at: 0 },
  { weekday: 2, opens_at: 0, closes_at: 120 },
]
/** Sunday 02:30–10:00: on 28 March 2027 its opening falls in the skipped hour. */
const SUNDAY_EARLY = [{ weekday: 7, opens_at: 150, closes_at: 600 }]
/** Saturday 20:00–02:30: on 27 March 2027 its closing falls in the skipped hour. */
const SATURDAY_LATE = [{ weekday: 6, opens_at: 1200, closes_at: 150 }]
/** Sunday 02:00–02:45: wholly inside the skipped hour on 28 March 2027. */
const SUNDAY_SKIPPED = [{ weekday: 7, opens_at: 120, closes_at: 165 }]

// December is winter time in Copenhagen: local = UTC + 1 hour.
const winter = (date: string, time: string) =>
  new Date(`${date}T${time}:00+01:00`)

describe("copenhagenLocalInstant", () => {
  it.each([
    {
      date: "2027-03-28",
      minutes: 105,
      expected: "2027-03-28T00:45:00.000Z",
      reason: "BVA: 01:45, the last quarter before the skipped hour",
    },
    {
      date: "2027-03-28",
      minutes: 150,
      expected: "2027-03-28T01:00:00.000Z",
      reason: "EP: 02:30 in the skipped spring hour happens at 03:00",
    },
    {
      date: "2027-03-28",
      minutes: 180,
      expected: "2027-03-28T01:00:00.000Z",
      reason: "BVA: 03:00, the first time after the skipped hour",
    },
    {
      date: "2026-10-25",
      minutes: 150,
      expected: "2026-10-25T00:30:00.000Z",
      reason:
        "EP: 02:30 in the repeated autumn hour takes its first occurrence",
    },
    {
      date: "2026-10-25",
      minutes: 180,
      expected: "2026-10-25T02:00:00.000Z",
      reason: "BVA: 03:00, after the repeated hour, in winter time",
    },
  ])("$reason", ({ date, minutes, expected }) => {
    expect(copenhagenLocalInstant(date, minutes).toISOString()).toBe(expected)
  })
})

describe("scheduledStateAt", () => {
  it.each([
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "10:59"),
      expected: "closed",
      reason: "BVA: one minute before the first opening",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "11:00"),
      expected: "open",
      reason: "BVA: the opening minute is inclusive",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "13:59"),
      expected: "open",
      reason: "BVA: the last minute before closing",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "14:00"),
      expected: "closed",
      reason: "BVA: the closing minute is exclusive",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "17:00"),
      expected: "open",
      reason: "BVA: the second period's opening",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "22:00"),
      expected: "closed",
      reason: "BVA: the second period's closing",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-07", "12:00"),
      expected: "closed",
      reason: "EP: a Monday without periods is closed all day",
    },
    {
      periods: [],
      at: winter("2026-12-01", "12:00"),
      expected: "closed",
      reason: "EP: a week without opening hours is never scheduled open",
    },
    {
      periods: FRIDAY_NIGHT,
      at: winter("2026-12-05", "01:59"),
      expected: "open",
      reason: "EP: a Friday period past midnight is open early on Saturday",
    },
    {
      periods: FRIDAY_NIGHT,
      at: winter("2026-12-05", "02:00"),
      expected: "closed",
      reason: "BVA: the Friday period closes at 02:00 on Saturday",
    },
    {
      periods: SUNDAY_EARLY,
      at: new Date("2027-03-28T00:59:00Z"),
      expected: "closed",
      reason: "BVA: before 03:00 on the spring change day",
    },
    {
      periods: SUNDAY_EARLY,
      at: new Date("2027-03-28T01:00:00Z"),
      expected: "open",
      reason: "EP: an opening in the skipped hour opens at 03:00",
    },
    {
      periods: SUNDAY_EARLY,
      at: new Date("2026-10-25T00:29:00Z"),
      expected: "closed",
      reason: "BVA: before the first 02:30 on the autumn change day",
    },
    {
      periods: SUNDAY_EARLY,
      at: new Date("2026-10-25T00:30:00Z"),
      expected: "open",
      reason: "EP: an opening in the repeated hour opens at its first 02:30",
    },
    {
      periods: SATURDAY_LATE,
      at: new Date("2027-03-28T00:59:00Z"),
      expected: "open",
      reason: "BVA: 01:59, the last minute before the skipped hour, still open",
    },
    {
      periods: SATURDAY_LATE,
      at: new Date("2027-03-28T01:00:00Z"),
      expected: "closed",
      reason: "EP: a 02:30 closing in the skipped spring hour happens at 03:00",
    },
  ])("$reason", ({ periods, at, expected }) => {
    expect(scheduledStateAt(periods, at)).toBe(expected)
  })
})

describe("nextOpeningAfter", () => {
  it.each([
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "10:00"),
      expected: "2026-12-01T11:00:00+01:00",
      reason: "EP: before lunch, today at 11:00",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "11:00"),
      expected: "2026-12-01T17:00:00+01:00",
      reason: "BVA: at an opening, the next one is exclusive of now",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "12:00"),
      expected: "2026-12-01T17:00:00+01:00",
      reason: "EP: closed by hand during lunch, the dinner opening",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-07", "12:00"),
      expected: "2026-12-08T11:00:00+01:00",
      reason: "EP: on a Monday closed all day, Tuesday's first opening",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "22:00"),
      expected: "2026-12-08T11:00:00+01:00",
      reason: "BVA: after the last period, the same weekday a week later",
    },
    {
      periods: BACK_TO_BACK,
      at: winter("2026-12-07", "18:00"),
      expected: "2026-12-14T17:00:00+01:00",
      reason: "EP: back-to-back periods across midnight are one opening",
    },
    {
      periods: SUNDAY_SKIPPED,
      at: new Date("2027-03-27T23:30:00Z"),
      expected: "2027-04-04T02:00:00+02:00",
      reason:
        "EP: a period wholly in the skipped hour never opens; the next Sunday's does",
    },
    {
      periods: [],
      at: winter("2026-12-01", "10:00"),
      expected: null,
      reason: "EP: no opening without opening hours",
    },
  ])("$reason", ({ periods, at, expected }) => {
    expect(nextOpeningAfter(periods, at)).toEqual(
      expected ? new Date(expected) : null,
    )
  })
})

describe("nextChangeAfter", () => {
  it.each([
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "10:59"),
      expected: { kind: "open", at: "2026-12-01T11:00:00+01:00" },
      reason: "BVA: closed a minute before opening, it opens next",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "11:00"),
      expected: { kind: "closed", at: "2026-12-01T14:00:00+01:00" },
      reason: "BVA: at the opening, the closing is next",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "14:00"),
      expected: { kind: "open", at: "2026-12-01T17:00:00+01:00" },
      reason: "BVA: at the closing, the next opening is next",
    },
    {
      periods: FRIDAY_NIGHT,
      at: winter("2026-12-04", "23:00"),
      expected: { kind: "closed", at: "2026-12-05T02:00:00+01:00" },
      reason: "EP: a Friday evening closes at 02:00 on Saturday",
    },
    {
      periods: SATURDAY_LATE,
      at: winter("2027-03-27", "23:00"),
      expected: { kind: "closed", at: "2027-03-28T03:00:00+02:00" },
      reason:
        "EP: Saturday 27 March 2027 20:00–02:30 closes at 03:00 summer time",
    },
    {
      periods: BACK_TO_BACK,
      at: winter("2026-12-07", "18:00"),
      expected: { kind: "closed", at: "2026-12-08T02:00:00+01:00" },
      reason: "EP: midnight between back-to-back periods is no change",
    },
    {
      periods: [],
      at: winter("2026-12-01", "10:00"),
      expected: null,
      reason: "EP: no change without opening hours",
    },
  ])("$reason", ({ periods, at, expected }) => {
    expect(nextChangeAfter(periods, at)).toEqual(
      expected ? { kind: expected.kind, at: new Date(expected.at) } : null,
    )
  })
})

/** Tuesday 1 December 2026 only, so the latest boundary can be a week back. */
const TUESDAY_ONLY = [{ weekday: 2, opens_at: 660, closes_at: 1320 }]

describe("latestBoundaryAtOrBefore", () => {
  it.each([
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "11:00"),
      expected: { kind: "open", at: "2026-12-01T11:00:00+01:00" },
      reason: "BVA: the opening itself is at or before now",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "10:59"),
      expected: { kind: "closed", at: "2026-11-24T22:00:00+01:00" },
      reason: "BVA: a minute before opening, last week's closing is latest",
    },
    {
      periods: TUESDAY_SPLIT,
      at: winter("2026-12-01", "15:00"),
      expected: { kind: "closed", at: "2026-12-01T14:00:00+01:00" },
      reason: "EP: between lunch and dinner, the lunch closing is latest",
    },
    {
      periods: TUESDAY_ONLY,
      at: winter("2026-12-08", "10:00"),
      expected: { kind: "closed", at: "2026-12-01T22:00:00+01:00" },
      reason: "EP: a week with one period looks back a whole week",
    },
    {
      periods: FRIDAY_NIGHT,
      at: winter("2026-12-05", "01:00"),
      expected: { kind: "open", at: "2026-12-04T17:00:00+01:00" },
      reason: "EP: after midnight, Friday evening's opening is latest",
    },
    {
      periods: BACK_TO_BACK,
      at: winter("2026-12-08", "01:00"),
      expected: { kind: "open", at: "2026-12-07T17:00:00+01:00" },
      reason: "EP: midnight between back-to-back periods is no boundary",
    },
    {
      periods: [],
      at: winter("2026-12-01", "10:00"),
      expected: null,
      reason: "EP: no boundary without opening hours",
    },
    {
      periods: SUNDAY_EARLY,
      at: new Date("2027-03-28T03:00:00+02:00"),
      expected: { kind: "open", at: "2027-03-28T03:00:00+02:00" },
      reason:
        "EP: on 28 March 2027 an opening at 02:30, in the skipped hour, happens at 03:00",
    },
    {
      periods: [{ weekday: 6, opens_at: 1200, closes_at: 150 }],
      at: new Date("2026-10-25T05:00:00+01:00"),
      expected: { kind: "closed", at: "2026-10-25T02:30:00+02:00" },
      reason:
        "EP: a Saturday-night closing at 02:30 on 25 October 2026 is the first of the repeated hour",
    },
  ])("$reason", ({ periods, at, expected }) => {
    expect(latestBoundaryAtOrBefore(periods, at)).toEqual(
      expected ? { kind: expected.kind, at: new Date(expected.at) } : null,
    )
  })
})

describe("decideScheduledChange", () => {
  const tuesday = (time: string) => winter("2026-12-01", time)
  const open = { is_active: true, is_open: true }
  const closed = { is_active: true, is_open: false }
  it.each([
    {
      state: closed,
      latest_entry_at: tuesday("09:00"),
      at: tuesday("11:00"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason: "BVA: opens at the exact minute of the opening",
    },
    {
      state: open,
      latest_entry_at: tuesday("11:00"),
      at: tuesday("14:00"),
      expected: { change: "closed", boundary_at: tuesday("14:00") },
      reason: "BVA: closes at the exact minute of the closing",
    },
    {
      state: open,
      latest_entry_at: tuesday("11:00"),
      at: tuesday("11:00"),
      expected: { change: "none" },
      reason: "EP: a second run changes nothing after the applied change",
    },
    {
      state: closed,
      latest_entry_at: tuesday("12:00"),
      at: tuesday("13:59"),
      expected: { change: "none" },
      reason: "EP: staff closing by hand at 12:00 lasts through the period",
    },
    {
      state: closed,
      latest_entry_at: tuesday("12:00"),
      at: tuesday("17:00"),
      expected: { change: "open", boundary_at: tuesday("17:00") },
      reason: "EP: the next opening after a closing by hand opens again",
    },
    {
      state: open,
      latest_entry_at: tuesday("15:00"),
      at: tuesday("17:00"),
      expected: { change: "none" },
      reason: "EP: opened by hand at 15:00, the 17:00 opening writes nothing",
    },
    {
      state: open,
      latest_entry_at: tuesday("15:00"),
      at: tuesday("22:00"),
      expected: { change: "closed", boundary_at: tuesday("22:00") },
      reason: "EP: opened by hand at 15:00, it closes at 22:00",
    },
    {
      state: { is_active: false, is_open: false },
      latest_entry_at: tuesday("09:00"),
      at: tuesday("11:00"),
      expected: { change: "none" },
      reason: "EP: an opening never opens an inactive Restaurant",
    },
    {
      state: closed,
      latest_entry_at: tuesday("12:00"),
      at: tuesday("12:01"),
      expected: { change: "none" },
      reason: "EP: reactivated at 12:00, it stays closed through the period",
    },
    {
      state: closed,
      latest_entry_at: tuesday("10:55"),
      at: tuesday("11:10"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason: "EP: an opening missed during downtime opens on the next run",
    },
    {
      state: closed,
      latest_entry_at: null,
      at: tuesday("11:00"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason: "EP: a Restaurant without History follows its hours",
    },
    {
      state: closed,
      latest_entry_at: tuesday("09:00"),
      at: tuesday("15:00"),
      expected: { change: "none" },
      reason: "EP: a closing of an already closed Restaurant writes nothing",
    },
    {
      state: closed,
      latest_entry_at: tuesday("10:00"),
      settled_at: tuesday("11:30"),
      at: tuesday("11:31"),
      expected: { change: "none" },
      reason:
        "EP: an opening at or before a save that left a change by hand in force does not apply",
    },
    {
      state: closed,
      latest_entry_at: tuesday("10:00"),
      settled_at: tuesday("11:00"),
      at: tuesday("11:00"),
      expected: { change: "none" },
      reason: "BVA: an opening at the very time it was settled does not apply",
    },
    {
      state: open,
      latest_entry_at: tuesday("10:00"),
      settled_at: tuesday("11:30"),
      at: tuesday("14:00"),
      expected: { change: "closed", boundary_at: tuesday("14:00") },
      reason: "EP: the next boundary after the settled time applies",
    },
  ])(
    "$reason",
    ({ state, latest_entry_at, settled_at = null, at, expected }) => {
      expect(
        decideScheduledChange(
          { ...state, periods: TUESDAY_SPLIT, latest_entry_at, settled_at },
          at,
        ),
      ).toEqual(expected)
    },
  )

  it("EP: shortening today's closing from 22:00 to 20:00 at 21:00 closes at once", () => {
    const shortened = [
      { weekday: 2, opens_at: 660, closes_at: 840 },
      { weekday: 2, opens_at: 1020, closes_at: 1200 },
    ]
    expect(
      decideScheduledChange(
        {
          ...open,
          periods: shortened,
          latest_entry_at: tuesday("17:00"),
          settled_at: null,
        },
        tuesday("21:00"),
      ),
    ).toEqual({ change: "closed", boundary_at: tuesday("20:00") })
  })

  it("EP: a Restaurant without opening hours is never changed", () => {
    expect(
      decideScheduledChange(
        { ...open, periods: [], latest_entry_at: null, settled_at: null },
        tuesday("23:00"),
      ),
    ).toEqual({ change: "none" })
  })
})

describe("decideSavedHoursChange", () => {
  const tuesday = (time: string) => winter("2026-12-01", time)
  const open = { is_active: true, is_open: true }
  const closed = { is_active: true, is_open: false }
  /** Tuesday 11:00–22:00: the lunch period extended past 14:00. */
  const ALL_DAY = [{ weekday: 2, opens_at: 660, closes_at: 1320 }]
  it.each([
    {
      state: closed,
      periods: ALL_DAY,
      at: tuesday("15:00"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason:
        "EP: closed by the 14:00 closing, hours saved at 15:00 that say open open at once (#298)",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      at: tuesday("12:00"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason:
        "EP: first hours saved during an opening, with no change by hand since its start, open at once (#298)",
    },
    {
      state: open,
      periods: TUESDAY_SPLIT,
      at: tuesday("15:00"),
      expected: { change: "closed", boundary_at: tuesday("14:00") },
      reason: "EP: hours saved outside the periods close at once",
    },
    {
      state: open,
      periods: TUESDAY_SPLIT,
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason: "EP: the state the hours already say writes nothing",
    },
    {
      state: { is_active: false, is_open: false },
      periods: TUESDAY_SPLIT,
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason: "EP: saved hours never open an inactive Restaurant",
    },
    {
      state: open,
      periods: [],
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason: "EP: clearing the hours leaves the Restaurant as it is",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("11:30"),
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason:
        "EP: closed by hand at 11:30, first hours saved at 12:00 leave it Closed until the next boundary (decision 3)",
    },
    {
      state: open,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("15:00"),
      at: tuesday("16:00"),
      expected: { change: "none" },
      reason:
        "EP: opened by hand at 15:00, first hours saved at 16:00 leave it Open until the next boundary (decision 3)",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("11:30"),
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason:
        "EP: reactivated at 11:30, first hours saved at 12:00 leave it Closed until the next opening (story 25)",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("10:59"),
      at: tuesday("12:00"),
      expected: { change: "open", boundary_at: tuesday("11:00") },
      reason: "BVA: changed by hand the minute before the opening, it opens",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("11:00"),
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason: "BVA: changed by hand at the very time of the opening",
    },
    {
      state: closed,
      periods: TUESDAY_SPLIT,
      by_hand_at: tuesday("11:01"),
      at: tuesday("12:00"),
      expected: { change: "none" },
      reason: "BVA: changed by hand the minute after the opening",
    },
  ])("$reason", ({ state, periods, by_hand_at = null, at, expected }) => {
    expect(
      decideSavedHoursChange({ ...state, periods, by_hand_at }, at),
    ).toEqual(expected)
  })
})

describe("changeByHandInForce", () => {
  const tuesday = (time: string) => winter("2026-12-01", time)
  const byHand = (time: string) => ({
    occurred_at: tuesday(time),
    by_opening_hours: false,
  })
  it.each([
    {
      periods: TUESDAY_SPLIT,
      latest_entry: byHand("12:00"),
      settled_at: null,
      at: tuesday("12:30"),
      expected: true,
      reason: "EP: closed by hand at 12:00, no boundary has passed since",
    },
    {
      periods: TUESDAY_SPLIT,
      latest_entry: byHand("11:00"),
      settled_at: null,
      at: tuesday("12:30"),
      expected: true,
      reason: "BVA: a change by hand at the very time of the boundary",
    },
    {
      periods: TUESDAY_SPLIT,
      latest_entry: byHand("15:00"),
      settled_at: null,
      at: tuesday("21:00"),
      expected: false,
      reason: "EP: opened by hand at 15:00, the 17:00 opening has passed",
    },
    {
      periods: [
        { weekday: 2, opens_at: 735, closes_at: 840 },
        { weekday: 2, opens_at: 1020, closes_at: 1320 },
      ],
      latest_entry: byHand("12:00"),
      settled_at: tuesday("12:30"),
      at: tuesday("12:40"),
      expected: true,
      reason:
        "EP: a 12:15 opening a save at 12:30 settled does not end the change by hand",
    },
    {
      periods: TUESDAY_SPLIT,
      latest_entry: { occurred_at: tuesday("17:00"), by_opening_hours: true },
      settled_at: null,
      at: tuesday("21:00"),
      expected: false,
      reason: "EP: the latest change was made by the hours",
    },
    {
      periods: TUESDAY_SPLIT,
      latest_entry: null,
      settled_at: null,
      at: tuesday("12:30"),
      expected: false,
      reason: "EP: a Restaurant without History",
    },
    {
      periods: [],
      latest_entry: byHand("09:00"),
      settled_at: null,
      at: tuesday("12:30"),
      expected: false,
      reason: "EP: without hours, nothing holds a change by hand",
    },
  ])("$reason", ({ periods, latest_entry, settled_at, at, expected }) => {
    expect(changeByHandInForce({ periods, latest_entry, settled_at }, at)).toBe(
      expected,
    )
  })
})

describe("nextChangeOf", () => {
  const tuesday = (time: string) => winter("2026-12-01", time)
  it.each([
    {
      state: { is_active: true, is_open: true },
      at: tuesday("12:00"),
      expected: { kind: "closed", at: tuesday("14:00") },
      reason: "EP: open during lunch, it closes at 14:00",
    },
    {
      state: { is_active: true, is_open: false },
      at: tuesday("12:00"),
      expected: { kind: "open", at: tuesday("17:00") },
      reason: "EP: closed by hand during lunch, it opens at 17:00",
    },
    {
      state: { is_active: true, is_open: true },
      at: tuesday("15:00"),
      expected: { kind: "closed", at: tuesday("22:00") },
      reason: "EP: opened by hand at 15:00, it closes at 22:00",
    },
    {
      state: { is_active: true, is_open: false },
      at: tuesday("22:00"),
      expected: { kind: "open", at: winter("2026-12-08", "11:00") },
      reason: "BVA: at the last closing, the next opening is a week ahead",
    },
    {
      state: { is_active: false, is_open: false },
      at: tuesday("12:00"),
      expected: null,
      reason: "EP: the hours never open an inactive Restaurant",
    },
  ])("$reason", ({ state, at, expected }) => {
    expect(nextChangeOf({ ...state, periods: TUESDAY_SPLIT }, at)).toEqual(
      expected,
    )
  })

  it("EP: no change without opening hours", () => {
    expect(
      nextChangeOf(
        { is_active: true, is_open: true, periods: [] },
        tuesday("12:00"),
      ),
    ).toBeNull()
  })
})
