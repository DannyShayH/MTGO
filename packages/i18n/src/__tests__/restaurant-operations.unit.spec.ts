import { test } from "node:test"
import assert from "node:assert/strict"
import {
  formatOperationsWeekday,
  operationsBusiestText,
  operationsBusyWeeks,
  operationsWeekdayOf,
  formatOperationsDuration,
  formatOperationsRate,
  operationsChangeText,
  operationsExclusionText,
  operationsHourLabels,
  operationsIncludedText,
  RESTAURANT_OPERATIONS_TEXT,
} from "../restaurant-operations.ts"

test("Danish and English operations text name the same things", () => {
  assert.deepEqual(
    Object.keys(RESTAURANT_OPERATIONS_TEXT.da).sort(),
    Object.keys(RESTAURANT_OPERATIONS_TEXT.en).sort(),
  )
})

test("a time reads in whole minutes and hours, and no average is never zero", () => {
  assert.equal(formatOperationsDuration(2400, "en"), "40 min")
  assert.equal(formatOperationsDuration(7380, "en"), "2 h 3 min")
  assert.equal(formatOperationsDuration(7200, "da"), "2 t")
  assert.equal(formatOperationsDuration(null, "da"), null)
})

test("a rate keeps one decimal in the locale's format and none is no rate", () => {
  assert.equal(formatOperationsRate(10, "en"), "10%")
  assert.equal(formatOperationsRate(66.7, "da"), "66,7 %")
  assert.equal(formatOperationsRate(null, "en"), null)
})

test("the repeated hour carries its UTC offset and the current hour says so far", () => {
  const labels = operationsHourLabels(
    [
      { local_time: "02:00", utc_offset: "+02:00", is_current: false },
      { local_time: "02:00", utc_offset: "+01:00", is_current: false },
      { local_time: "03:00", utc_offset: "+01:00", is_current: true },
    ],
    "da",
  )
  assert.deepEqual(labels, [
    "02:00 (+02:00)",
    "02:00 (+01:00)",
    "03:00 (indtil nu)",
  ])
})

test("the change from the previous 7 days reads faster, slower, same or none", () => {
  assert.equal(
    operationsChangeText(-10, 2700, "en"),
    "10% faster than the 7-day average of 45 min",
  )
  assert.equal(
    operationsChangeText(25, 2400, "da"),
    "25 % langsommere end gennemsnittet for 7 dage på 40 min",
  )
  assert.equal(
    operationsChangeText(0, 2400, "en"),
    "Same as the 7-day average of 40 min",
  )
  assert.equal(
    operationsChangeText(null, null, "en"),
    "No previous 7 days to compare with",
  )
})

test("included Orders and exclusions read as one line each", () => {
  assert.equal(operationsIncludedText(1, "en"), "1 Order included")
  assert.equal(operationsIncludedText(3, "da"), "3 ordrer talt med")
  assert.equal(
    operationsExclusionText(
      [
        { reason: "no_placement_time", count: 1 },
        { reason: "no_handover_time", count: 0 },
      ],
      "en",
    ),
    "1 excluded: no placement time",
  )
  assert.equal(
    operationsExclusionText(
      [
        { reason: "no_placement_time", count: 1 },
        { reason: "no_handover_time", count: 2 },
      ],
      "en",
    ),
    "3 excluded: 2 no handover time, 1 no placement time",
  )
  assert.equal(operationsExclusionText([], "da"), "Ingen udeladt")
})

test("a Scheduled Order left out of processing time reads as scheduled for later in both languages (#304)", () => {
  const exclusions = [
    { reason: "no_placement_time", count: 0 },
    { reason: "no_handover_time", count: 0 },
    { reason: "scheduled_order", count: 2 },
  ] as const
  assert.equal(
    operationsExclusionText([...exclusions], "da"),
    "2 udeladt: planlagt til senere",
  )
  assert.equal(
    operationsExclusionText([...exclusions], "en"),
    "2 excluded: scheduled for later",
  )
})

test("Busy hours names the busiest weekday and hour in both languages, or no Orders", () => {
  const busiest = { weekday: 5, local_time: "18:00", average: 14.2 }
  assert.equal(
    operationsBusiestText(busiest, "en"),
    "Busiest: Fri 18:00, 14.2 Orders on average",
  )
  assert.equal(
    operationsBusiestText(busiest, "da"),
    "Travlest: fre. kl. 18:00, 14,2 ordrer i gennemsnit",
  )
  assert.equal(operationsBusiestText(null, "en"), "No Orders in these 4 weeks")
})

test("Busy hours names its four weeks, with both years across a year end", () => {
  const weeks = (...isoWeeks: string[]) =>
    isoWeeks.map((iso_week) => ({ iso_week }))
  assert.equal(
    operationsBusyWeeks(weeks("2026-W44", "2026-W47"), "da"),
    "uge 44 – uge 47, 2026",
  )
  assert.equal(
    operationsBusyWeeks(weeks("2026-W51", "2027-W01"), "en"),
    "week 51, 2026 – week 1, 2027",
  )
})

test("an ISO weekday reads Monday first, short or in full", () => {
  assert.equal(formatOperationsWeekday(1, "en"), "Mon")
  assert.equal(formatOperationsWeekday(7, "en", "long"), "Sunday")
  assert.equal(formatOperationsWeekday(1, "da", "long"), "mandag")
})

test("the weekday of an instant is the one it falls on in Copenhagen", () => {
  // Sunday 22 November 2026 23:30 UTC is Monday 00:30 in Copenhagen.
  assert.equal(operationsWeekdayOf("2026-11-22T23:30:00.000Z"), 1)
  assert.equal(operationsWeekdayOf("2026-11-22T22:59:00.000Z"), 7)
})
