import { customerOpeningHours } from "../present-hours"

/** Tuesday 11:00–14:00 and 17:00–22:00, stored dinner first. */
const TUESDAY_SPLIT = [
  { weekday: 2, opens_at: 1020, closes_at: 1320 },
  { weekday: 2, opens_at: 660, closes_at: 840 },
]
const WEEK = [
  { weekday: 2, opens_at: 660, closes_at: 840 },
  { weekday: 2, opens_at: 1020, closes_at: 1320 },
]
// Tuesday 1 December 2026, 10:00 winter time: closed until 11:00.
const NOW = new Date("2026-12-01T10:00:00+01:00")
const NEXT_OPENING = "2026-12-01T10:00:00.000Z"

describe("customerOpeningHours", () => {
  it.each([
    {
      opening_hours_periods: undefined,
      is_active: true,
      is_open: false,
      expected: {},
      reason:
        "EP: without loaded hours, no fields, so the card looks as before",
    },
    {
      opening_hours_periods: [],
      is_active: true,
      is_open: false,
      expected: {},
      reason: "EP: with an empty week, no fields",
    },
    {
      opening_hours_periods: TUESDAY_SPLIT,
      is_active: true,
      is_open: false,
      expected: { opening_hours: WEEK, next_opening_at: NEXT_OPENING },
      reason: "EP: active and closed, the sorted week and the next opening",
    },
    {
      opening_hours_periods: TUESDAY_SPLIT,
      is_active: true,
      is_open: true,
      expected: { opening_hours: WEEK },
      reason: "EP: active and open, the week without a next opening",
    },
    {
      opening_hours_periods: TUESDAY_SPLIT,
      is_active: false,
      is_open: false,
      expected: { opening_hours: WEEK },
      reason: "EP: inactive and closed, the week without a next opening",
    },
    {
      opening_hours_periods: TUESDAY_SPLIT,
      is_active: false,
      is_open: true,
      expected: { opening_hours: WEEK },
      reason: "EP: inactive and open, the week without a next opening",
    },
  ])("$reason", ({ expected, ...restaurant }) => {
    expect(customerOpeningHours(restaurant, NOW)).toEqual(expected)
  })
})
