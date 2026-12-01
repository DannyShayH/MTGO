import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  nextChangeText,
  nextOpeningText,
  openingHoursWeek,
  todaysHoursText,
} from "../customer-opening-hours.ts"

// Tuesday 1 December 2026, winter time in Copenhagen (UTC + 1 hour).
const tuesdayMorning = new Date("2026-12-01T09:30:00+01:00")

describe("nextOpeningText", () => {
  const cases = [
    {
      reason: "EP: an opening later today gives the time only",
      at: "2026-12-01T11:00:00+01:00",
      da: "Åbner kl. 11:00",
      en: "Opens at 11:00",
    },
    {
      reason: "EP: an opening on another day names the weekday",
      at: "2026-12-02T11:00:00+01:00",
      da: "Åbner onsdag kl. 11:00",
      en: "Opens Wednesday at 11:00",
    },
    {
      reason: "BVA: the same weekday next week is not today",
      at: "2026-12-08T11:00:00+01:00",
      da: "Åbner tirsdag kl. 11:00",
      en: "Opens Tuesday at 11:00",
    },
    {
      reason: "BVA: the clock is Copenhagen's, not UTC's, across midnight",
      at: "2026-12-01T23:30:00Z",
      da: "Åbner onsdag kl. 00:30",
      en: "Opens Wednesday at 00:30",
    },
  ]
  for (const { reason, at, da, en } of cases) {
    it(reason, () => {
      assert.equal(nextOpeningText("da", at, tuesdayMorning), da)
      assert.equal(nextOpeningText("en", at, tuesdayMorning), en)
    })
  }
})

const WEEK = [
  { weekday: 5, opens_at: 1020, closes_at: 120 },
  { weekday: 2, opens_at: 1020, closes_at: 1320 },
  { weekday: 2, opens_at: 660, closes_at: 840 },
]

describe("todaysHoursText", () => {
  it("EP: lists today's periods in time order", () => {
    assert.equal(
      todaysHoursText("da", WEEK, tuesdayMorning),
      "I dag 11:00–14:00, 17:00–22:00",
    )
    assert.equal(
      todaysHoursText("en", WEEK, tuesdayMorning),
      "Today 11:00–14:00, 17:00–22:00",
    )
  })

  it("EP: shows a period past midnight with its closing time on the day it starts", () => {
    const friday = new Date("2026-12-04T12:00:00+01:00")
    assert.equal(todaysHoursText("en", WEEK, friday), "Today 17:00–02:00")
  })

  it("EP: says a day without periods is closed", () => {
    const monday = new Date("2026-12-07T12:00:00+01:00")
    assert.equal(todaysHoursText("da", WEEK, monday), "Lukket i dag")
    assert.equal(todaysHoursText("en", WEEK, monday), "Closed today")
  })
})

describe("openingHoursWeek", () => {
  it("EP: lists all seven days from Monday, past-midnight periods under the day they start, and marks today", () => {
    assert.deepEqual(openingHoursWeek("da", WEEK, tuesdayMorning), [
      { day: "Mandag", hours: "Lukket", isToday: false },
      { day: "Tirsdag", hours: "11:00–14:00, 17:00–22:00", isToday: true },
      { day: "Onsdag", hours: "Lukket", isToday: false },
      { day: "Torsdag", hours: "Lukket", isToday: false },
      { day: "Fredag", hours: "17:00–02:00", isToday: false },
      { day: "Lørdag", hours: "Lukket", isToday: false },
      { day: "Søndag", hours: "Lukket", isToday: false },
    ])
    assert.equal(openingHoursWeek("en", WEEK, tuesdayMorning)[4].day, "Friday")
  })
})

describe("nextChangeText", () => {
  const cases = [
    {
      reason: "EP: a closing later today gives the time only (#275)",
      change: { kind: "closed", at: "2026-12-01T22:00:00+01:00" },
      da: "Lukker kl. 22:00",
      en: "Closes at 22:00",
    },
    {
      reason: "EP: a closing after midnight names the weekday",
      change: { kind: "closed", at: "2026-12-02T02:00:00+01:00" },
      da: "Lukker onsdag kl. 02:00",
      en: "Closes Wednesday at 02:00",
    },
    {
      reason: "EP: an opening reads as the Customer's card does",
      change: { kind: "open", at: "2026-12-01T17:00:00+01:00" },
      da: "Åbner kl. 17:00",
      en: "Opens at 17:00",
    },
  ] as const
  for (const { reason, change, da, en } of cases) {
    it(reason, () => {
      assert.equal(nextChangeText("da", change, tuesdayMorning), da)
      assert.equal(nextChangeText("en", change, tuesdayMorning), en)
    })
  }
})
