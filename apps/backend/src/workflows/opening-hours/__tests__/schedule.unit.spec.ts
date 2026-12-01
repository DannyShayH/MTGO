import {
  copenhagenLocalInstant,
  nextChangeAfter,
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
