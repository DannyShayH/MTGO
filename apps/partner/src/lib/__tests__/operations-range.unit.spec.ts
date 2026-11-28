import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  operationsHref,
  parseOperationsRange,
  periodLabel,
  periodTick,
  rangeSpan,
  rangeWording,
} from "../operations-range.ts"
// The shared formatter itself: the package entry also exports .tsx charts,
// which node --test cannot load.
import { formatCount } from "../../../../../packages/charts/src/format-count.ts"

const week36 = {
  starts_on: "2026-08-31",
  ends_on: "2026-09-06",
  iso_week: "2026-W36",
}
const week47 = {
  starts_on: "2026-11-16",
  ends_on: "2026-11-22",
  iso_week: "2026-W47",
}
const week53 = {
  starts_on: "2026-12-28",
  ends_on: "2027-01-03",
  iso_week: "2026-W53",
}
const december = {
  starts_on: "2025-12-01",
  ends_on: "2025-12-31",
  iso_week: null,
}
const november = {
  starts_on: "2026-11-01",
  ends_on: "2026-11-30",
  iso_week: null,
}
const saturday = {
  starts_on: "2026-11-21",
  ends_on: "2026-11-21",
  iso_week: null,
}

describe("reading the Drift / Operations address (#268)", () => {
  for (const { params, expected, reason } of [
    { params: {}, expected: "7_days", reason: "no choice is seven days" },
    {
      params: { range: "12_weeks" },
      expected: "12_weeks",
      reason: "a known range is kept",
    },
    {
      params: { range: "2_years" },
      expected: "7_days",
      reason: "an unknown range falls back",
    },
    {
      params: { range: ["12_months", "30_days"] },
      expected: "7_days",
      reason: "a repeated range falls back",
    },
  ])
    it(`EP: ${reason}`, () => {
      assert.equal(parseOperationsRange(params), expected)
    })

  for (const { range, expected, reason } of [
    { range: "7_days", expected: "/operations", reason: "the default" },
    {
      range: "12_months",
      expected: "/operations?range=12_months",
      reason: "another range",
    },
  ] as const)
    it(`links ${reason}: ${expected}`, () => {
      assert.equal(operationsHref(range), expected)
    })
})

describe("naming a range in Danish and English (#268)", () => {
  for (const { range, locale, key, expected, reason } of [
    {
      range: "7_days",
      locale: "da",
      key: "title",
      expected: "Forrige 7 dage",
      reason: "the default heading is unchanged",
    },
    {
      range: "30_days",
      locale: "en",
      key: "title",
      expected: "Previous 30 days",
      reason: "the heading names the range",
    },
    {
      range: "12_months",
      locale: "da",
      key: "label",
      expected: "12 måneder",
      reason: "the select's Danish option",
    },
    {
      range: "12_weeks",
      locale: "en",
      key: "label",
      expected: "12 weeks",
      reason: "the select's English option",
    },
    {
      range: "12_weeks",
      locale: "da",
      key: "complete",
      expected: "hele uger",
      reason: "only complete weeks count",
    },
    {
      range: "12_months",
      locale: "en",
      key: "complete",
      expected: "complete months",
      reason: "only complete months count",
    },
    {
      range: "12_weeks",
      locale: "da",
      key: "each",
      expected: "om ugen i gennemsnit",
      reason: "the average per week",
    },
    {
      range: "12_weeks",
      locale: "en",
      key: "each",
      expected: "a week on average",
      reason: "the average per week",
    },
    {
      range: "12_months",
      locale: "da",
      key: "each",
      expected: "om måneden i gennemsnit",
      reason: "the average per month",
    },
    {
      range: "30_days",
      locale: "en",
      key: "each",
      expected: "a day on average",
      reason: "30 days still average per day",
    },
  ] as const)
    it(`${locale} ${range} ${key}: ${reason}`, () => {
      assert.equal(rangeWording(range, locale)[key], expected)
    })

  for (const { periods, unit, locale, expected, reason } of [
    {
      periods: [week36, week47],
      unit: "week",
      locale: "da",
      expected: "uge 36, 2026 – uge 47, 2026",
      reason: "the first and last ISO week",
    },
    {
      periods: [week36, week47],
      unit: "week",
      locale: "en",
      expected: "week 36, 2026 – week 47, 2026",
      reason: "the first and last ISO week",
    },
    {
      periods: [december, november],
      unit: "month",
      locale: "da",
      expected: "dec. 2025 – nov. 2026",
      reason: "months across the year end",
    },
    {
      periods: [december, november],
      unit: "month",
      locale: "en",
      expected: "Dec 2025 – Nov 2026",
      reason: "months across the year end",
    },
  ] as const)
    it(`spans ${reason} in ${locale}: ${expected}`, () => {
      assert.equal(rangeSpan([...periods], unit, locale), expected)
    })

  for (const { period, unit, locale, expected, reason } of [
    {
      period: week53,
      unit: "week",
      locale: "da",
      expected: "Uge 53, 28. dec. 2026 – 3. jan. 2027",
      reason: "week 53 runs into the next year",
    },
    {
      period: week53,
      unit: "week",
      locale: "en",
      expected: "Week 53, 28 Dec 2026 – 3 Jan 2027",
      reason: "week 53 runs into the next year",
    },
    {
      period: november,
      unit: "month",
      locale: "da",
      expected: "november 2026",
      reason: "a month in full",
    },
    {
      period: november,
      unit: "month",
      locale: "en",
      expected: "November 2026",
      reason: "a month in full",
    },
    {
      period: saturday,
      unit: "day",
      locale: "da",
      expected: "lør. 21. nov.",
      reason: "a day as today",
    },
    {
      period: saturday,
      unit: "day",
      locale: "en",
      expected: "Sat 21 Nov",
      reason: "a day as today",
    },
  ] as const)
    it(`names a row, ${reason}, in ${locale}: ${expected}`, () => {
      assert.equal(periodLabel(period, unit, locale), expected)
    })

  for (const { period, unit, periodCount, locale, expected, reason } of [
    {
      period: saturday,
      unit: "day",
      periodCount: 7,
      locale: "da",
      expected: { tick: "lør.", notes: ["21."] },
      reason: "7 days by weekday, as today",
    },
    {
      period: saturday,
      unit: "day",
      periodCount: 30,
      locale: "en",
      expected: { tick: "21", notes: ["Nov"] },
      reason: "30 days by day of the month",
    },
    {
      period: week47,
      unit: "week",
      periodCount: 12,
      locale: "da",
      expected: { tick: "U47", notes: ["16. nov."] },
      reason: "a Danish week over its Monday",
    },
    {
      period: week47,
      unit: "week",
      periodCount: 12,
      locale: "en",
      expected: { tick: "W47", notes: ["16 Nov"] },
      reason: "an English week over its Monday",
    },
    {
      period: november,
      unit: "month",
      periodCount: 12,
      locale: "da",
      expected: { tick: "nov.", notes: ["2026"] },
      reason: "a month over its year",
    },
  ] as const)
    it(`ticks a bar: ${reason}`, () => {
      assert.deepEqual(periodTick(period, unit, periodCount, locale), expected)
    })
})

describe("writing a count (#268)", () => {
  for (const { count, locale, expected, reason } of [
    {
      count: 1494,
      locale: "da",
      expected: "1.494",
      reason: "Danish groups by points",
    },
    {
      count: 1494,
      locale: "en",
      expected: "1,494",
      reason: "English groups by commas",
    },
    {
      count: 999,
      locale: "da",
      expected: "999",
      reason: "BVA: below 1,000 has no separator",
    },
  ] as const)
    it(`${reason}: ${expected}`, () => {
      assert.equal(formatCount(count, locale), expected)
    })
})
