import {
  formatOperationsDay,
  formatText,
  RESTAURANT_OPERATIONS_TEXT,
  type Locale,
} from "@dtc/i18n"

/**
 * The Drift / Operations address (#268): the complete Copenhagen periods
 * the per-period cards look back over, as the Admin offers them (#267).
 * The previous seven days are the default, and an unknown value falls back
 * to them.
 */
export const OPERATIONS_RANGES = [
  "7_days",
  "30_days",
  "12_weeks",
  "12_months",
] as const

export type OperationsRange = (typeof OPERATIONS_RANGES)[number]
export type PeriodUnit = "day" | "week" | "month"

/** One period of a range: its first and last Copenhagen date, and its ISO week. */
export type RangePeriod = {
  starts_on: string
  ends_on: string
  iso_week: string | null
}

export const DEFAULT_RANGE: OperationsRange = "7_days"

const UNITS: Record<OperationsRange, PeriodUnit> = {
  "7_days": "day",
  "30_days": "day",
  "12_weeks": "week",
  "12_months": "month",
}

export const isOperationsRange = (value: unknown): value is OperationsRange =>
  OPERATIONS_RANGES.some((range) => range === value)

export function parseOperationsRange(
  params: Record<string, string | string[] | undefined>,
): OperationsRange {
  return isOperationsRange(params.range) ? params.range : DEFAULT_RANGE
}

export const operationsHref = (range: OperationsRange) =>
  range === DEFAULT_RANGE ? "/operations" : `/operations?range=${range}`

const intlLocale = (locale: Locale) => (locale === "da" ? "da-DK" : "en-GB")

/** How the page names a range, its periods and the average per period. */
export function rangeWording(range: OperationsRange, locale: Locale) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const unit = UNITS[range]
  const label = text[`range_${range}`]
  return {
    label,
    unit,
    title: formatText(text.previous_range, { range: label }),
    complete: text[`complete_${unit}s`],
    each: text[`average_per_${unit}`],
    /** The unit as a word in a sentence: "uge" / "week". */
    unitWord: text[`unit_${unit}`],
    averageKey: text[`average_key_${range}`],
    averageName: text[`average_name_${range}`],
    placementsTitle: text[`placements_per_${unit}`],
    placementsHint: text[`placements_per_${unit}_hint`],
    processingTitle: text[`processing_per_${unit}`],
    /** The table's first column heading. */
    header: text[unit],
  }
}

const formatDate = (
  date: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    ...options,
  }).format(new Date(`${date}T00:00:00Z`))

/** The ISO week and its year, which can differ from the calendar year. */
const isoWeek = (period: RangePeriod) => {
  const [year, week] = (period.iso_week ?? "").split("-W")
  return { year, week: Number(week) }
}

/**
 * A period named in full, as its table row: "lør. 21. nov." / "Sat 21 Nov",
 * "Uge 53, 28. dec. 2026 – 3. jan. 2027" or "november 2026".
 */
export function periodLabel(
  period: RangePeriod,
  unit: PeriodUnit,
  locale: Locale,
) {
  if (unit === "week") {
    const edge = { day: "numeric", month: "short", year: "numeric" } as const
    return formatText(RESTAURANT_OPERATIONS_TEXT[locale].week_label, {
      week: isoWeek(period).week,
      from: formatDate(period.starts_on, locale, edge),
      to: formatDate(period.ends_on, locale, edge),
    })
  }
  if (unit === "month")
    return formatDate(period.starts_on, locale, {
      month: "long",
      year: "numeric",
    })
  return formatOperationsDay(period.starts_on, locale)
}

/**
 * A period named briefly, as the first or last of a range in a heading:
 * "lør. 21. nov.", "uge 36, 2026" or "nov. 2026".
 */
export function periodSpan(
  period: RangePeriod,
  unit: PeriodUnit,
  locale: Locale,
) {
  if (unit === "week")
    return formatText(
      RESTAURANT_OPERATIONS_TEXT[locale].week_span,
      isoWeek(period),
    )
  if (unit === "month")
    return formatDate(period.starts_on, locale, {
      month: "short",
      year: "numeric",
    })
  return formatOperationsDay(period.starts_on, locale)
}

/** "uge 36, 2026 – uge 47, 2026", the first and last period of a range. */
export const rangeSpan = (
  periods: RangePeriod[],
  unit: PeriodUnit,
  locale: Locale,
) =>
  `${periodSpan(periods[0], unit, locale)} – ${periodSpan(periods.at(-1)!, unit, locale)}`

/**
 * A bar's axis tick and the note under it: the weekday over the day of the
 * month for 7 days (the heading names the months), the day of the month over
 * the month for 30, the ISO week over its Monday, or the month over its year.
 */
export function periodTick(
  period: RangePeriod,
  unit: PeriodUnit,
  periodCount: number,
  locale: Locale,
): { tick: string; notes: string[] } {
  const { starts_on } = period
  if (unit === "week")
    return {
      tick: formatText(RESTAURANT_OPERATIONS_TEXT[locale].week_tick, {
        week: isoWeek(period).week,
      }),
      notes: [
        formatDate(starts_on, locale, { day: "numeric", month: "short" }),
      ],
    }
  if (unit === "month")
    return {
      tick: formatDate(starts_on, locale, { month: "short" }),
      notes: [formatDate(starts_on, locale, { year: "numeric" })],
    }
  if (periodCount > 7)
    return {
      tick: formatDate(starts_on, locale, { day: "numeric" }),
      notes: [formatDate(starts_on, locale, { month: "short" })],
    }
  const [weekday, dayOfMonth] = formatOperationsDay(starts_on, locale).split(
    " ",
  )
  return { tick: weekday, notes: [dayOfMonth] }
}
