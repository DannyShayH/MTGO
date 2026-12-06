import {
  CANCELLATION_CATEGORIES,
  type CancellationCategory,
} from "../../modules/order-operation/models/order-operation"
import type {
  CopenhagenUnit,
  PlacementOutcome,
  PlacementPeriod,
} from "../../modules/order-operation/service"
import {
  addCopenhagenDays,
  addCopenhagenMonths,
  copenhagenDateOf,
  copenhagenDayStart,
  copenhagenParts,
  copenhagenUtcOffset,
  isoWeekOf,
  isoWeekStart,
} from "../shared/copenhagen-time"

const HOUR_MS = 60 * 60 * 1000
const HOURS_SHOWN = 24
const DAYS_SHOWN = 7

/** A range of time: from `starts_at`, inclusive, to `ends_at`, exclusive. */
export type Period = PlacementPeriod

/** The rolling 24 hours (#261): from `now` minus 24 hours to `now`. */
export const last24Hours = (now: Date): Period => ({
  starts_at: new Date(now.getTime() - HOURS_SHOWN * HOUR_MS).toISOString(),
  ends_at: now.toISOString(),
})

/**
 * The start of the clock hour an instant falls in. Copenhagen's offset is
 * always whole hours, so its clock hours start on UTC hours, and the
 * repeated hour on the night the clocks go back is two separate hours.
 */
const hourStart = (instant: Date) =>
  Math.floor(instant.getTime() / HOUR_MS) * HOUR_MS

/**
 * The 24 Copenhagen clock hours ending with the current one, which runs
 * only up to `now`: the period the Orders per hour chart counts.
 */
export const hourWindow = (now: Date): Period => ({
  starts_at: new Date(
    hourStart(now) - (HOURS_SHOWN - 1) * HOUR_MS,
  ).toISOString(),
  ends_at: now.toISOString(),
})

/**
 * The previous seven complete Copenhagen calendar days: from midnight a week
 * before today to midnight starting today. A 23- or 25-hour day is one day.
 */
export const previousSevenDays = (now: Date): Period & { dates: string[] } => {
  const today = copenhagenDateOf(now)
  const dates = Array.from({ length: DAYS_SHOWN }, (_, index) =>
    addCopenhagenDays(today, index - DAYS_SHOWN),
  )
  return {
    starts_at: copenhagenDayStart(dates[0]).toISOString(),
    ends_at: copenhagenDayStart(today).toISOString(),
    dates,
  }
}

/**
 * The ranges of complete periods an operator can look back over (#267):
 * the previous seven days (the default), 30 days, 12 ISO weeks or 12
 * calendar months, all on the Copenhagen calendar.
 */
export const OPERATIONS_RANGES = [
  "7_days",
  "30_days",
  "12_weeks",
  "12_months",
] as const
export type OperationsRange = (typeof OPERATIONS_RANGES)[number]

/** What the read covers when no range is chosen: the previous seven days. */
export const DEFAULT_RANGE: OperationsRange = "7_days"

/** What one bar of each range is, and how many there are. */
const RANGE_PERIODS: Record<
  OperationsRange,
  { unit: CopenhagenUnit; count: number }
> = {
  "7_days": { unit: "day", count: 7 },
  "30_days": { unit: "day", count: 30 },
  "12_weeks": { unit: "week", count: 12 },
  "12_months": { unit: "month", count: 12 },
}

/** The first Copenhagen date of the day, ISO week or month a date is in. */
const periodStart = (date: string, unit: CopenhagenUnit) => {
  if (unit === "week") return isoWeekStart(date)
  if (unit === "month") return `${date.slice(0, 8)}01`
  return date
}

/** The first date of the period `count` periods after one starting on `date`. */
const shiftPeriod = (date: string, unit: CopenhagenUnit, count: number) => {
  if (unit === "week") return addCopenhagenDays(date, 7 * count)
  if (unit === "month") return addCopenhagenMonths(date, count)
  return addCopenhagenDays(date, count)
}

/**
 * One period of a range: its first and last Copenhagen date, and the ISO
 * week (`YYYY-Www`) when it is one.
 */
export type RangePeriod = {
  starts_on: string
  ends_on: string
  iso_week: string | null
}

/**
 * The complete Copenhagen periods of a range before the current one (#267),
 * oldest first: days, ISO weeks from Monday 00:00, or calendar months. Each
 * period is one, however many hours it has, so a 25-hour day, a week or
 * month with a clock change, or February counts once.
 */
export const previousRange = (now: Date, range: OperationsRange) => {
  const { unit, count } = RANGE_PERIODS[range]
  return { range, ...previousPeriods(now, unit, count) }
}

/** The `count` complete Copenhagen periods of a unit before the current one. */
const previousPeriods = (now: Date, unit: CopenhagenUnit, count: number) => {
  const current = periodStart(copenhagenDateOf(now), unit)
  const periods: RangePeriod[] = Array.from({ length: count }, (_, index) => {
    const starts_on = shiftPeriod(current, unit, index - count)
    return {
      starts_on,
      ends_on: addCopenhagenDays(shiftPeriod(starts_on, unit, 1), -1),
      iso_week: unit === "week" ? isoWeekOf(starts_on) : null,
    }
  })
  return {
    unit,
    starts_at: copenhagenDayStart(periods[0].starts_on).toISOString(),
    ends_at: copenhagenDayStart(current).toISOString(),
    periods,
  }
}

/** Placements by how the Orders stand now (#263): cancelled, ended or open. */
export type PlacementCount = { outcome: PlacementOutcome; count: number }

/** The placements with an outcome, in however many groups they were counted. */
export const countOutcome = (
  rows: PlacementCount[],
  outcome: PlacementOutcome,
) =>
  rows
    .filter((row) => row.outcome === outcome)
    .reduce((sum, { count }) => sum + count, 0)

/**
 * Orders placed in a period, with those now cancelled by category (#261).
 * A cancelled Order stays in the volume: cancellations are part of it, not
 * taken from it. Every category is named, zero when none.
 */
export const placementsFigure = (rows: PlacementCount[], period: Period) => {
  const cancelledBy = (category: CancellationCategory) =>
    countOutcome(rows, category)
  const categories = CANCELLATION_CATEGORIES.map((category) => ({
    category,
    count: cancelledBy(category),
  }))
  return {
    period,
    total: rows.reduce((sum, { count }) => sum + count, 0),
    cancelled: {
      total: categories.reduce((sum, { count }) => sum + count, 0),
      categories,
    },
    // Placements are selected by placement time; an Order without one
    // (legacy) cannot be in any period, so none is left out of it.
    exclusions: [],
  }
}

/**
 * Placements in each of the last 24 Copenhagen clock hours (#261), oldest
 * first. Each hour states its Copenhagen clock time and UTC offset, so the
 * repeated hour on the night the clocks go back reads as two hours; the
 * current hour is marked `is_current`; an hour without Orders is a real zero.
 */
export const ordersPerHourFigure = (
  rows: { starts_at: string; count: number }[],
  now: Date,
) => {
  const period = hourWindow(now)
  const counts = new Map<number, number>()
  for (const { starts_at, count } of rows) {
    const start = Date.parse(starts_at)
    counts.set(start, (counts.get(start) ?? 0) + count)
  }
  const first = Date.parse(period.starts_at)
  const hours = Array.from({ length: HOURS_SHOWN }, (_, index) => {
    const start = new Date(first + index * HOUR_MS)
    const { hour } = copenhagenParts(start)
    return {
      starts_at: start.toISOString(),
      local_time: `${String(hour).padStart(2, "0")}:00`,
      utc_offset: copenhagenUtcOffset(start),
      is_current: index === HOURS_SHOWN - 1,
      count: counts.get(start.getTime()) ?? 0,
    }
  })
  return {
    period,
    total: hours.reduce((sum, { count }) => sum + count, 0),
    hours,
    exclusions: [],
  }
}

/** The average per period of a range: its total over its number of periods. */
const averagePer = (total: number, periods: number) =>
  Math.round((total / periods) * 10) / 10

/**
 * Placements in each complete Copenhagen period of a range (#261, #267):
 * the previous seven days by default, or 30 days, 12 ISO weeks or 12
 * months. The average per period (ADR-0015) is the total divided by the
 * number of periods, rounded to one decimal, so a period without Orders
 * and a day, week or month of unusual length each count as one.
 */
export const placementsPerDayFigure = (
  rows: { starts_on: string; count: number }[],
  now: Date,
  chosen: OperationsRange = DEFAULT_RANGE,
) => {
  const { range, unit, periods, ...period } = previousRange(now, chosen)
  const counts = new Map(rows.map(({ starts_on, count }) => [starts_on, count]))
  const counted = periods.map((rangePeriod) => ({
    ...rangePeriod,
    count: counts.get(rangePeriod.starts_on) ?? 0,
  }))
  const total = counted.reduce((sum, { count }) => sum + count, 0)
  return {
    range,
    unit,
    period,
    total,
    periods: counted,
    average_per_period: averagePer(total, counted.length),
    exclusions: [],
  }
}

/** The complete ISO weeks Busy hours averages over (#269). */
export const BUSY_HOURS_WEEKS = 4
const HOURS_PER_DAY = 24
/** ISO weekdays: 1 for Monday to 7 for Sunday. */
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

/**
 * The four complete ISO weeks before the current one (#269), Monday 00:00
 * to Monday 00:00 Copenhagen time, oldest first.
 */
export const previousFourWeeks = (now: Date) =>
  previousPeriods(now, "week", BUSY_HOURS_WEEKS)

/**
 * Busy hours (#269, ADR-0015): the average number of Orders placed in each
 * Copenhagen clock hour of each weekday over the four complete ISO weeks
 * before the current one. Every average divides by 4, so an hour reads "on a
 * usual week": both 02:00 hours of the night the clocks go back count into
 * 02:00, the missing 02:00 of the night they go forward counts as 0 for that
 * week, and an hour without Orders is a real 0. Cancelled Orders stay in,
 * as for placements. The busiest hour is the one with the most placements,
 * the earlier in the week on a tie, or null without Orders.
 */
export const busyHoursFigure = (
  rows: { weekday: number; hour: number; count: number }[],
  now: Date,
) => {
  const { periods: weeks, starts_at, ends_at } = previousFourWeeks(now)
  const counts = new Map(
    rows.map(({ weekday, hour, count }) => [`${weekday}:${hour}`, count]),
  )
  const countOf = (weekday: number, hour: number) =>
    counts.get(`${weekday}:${hour}`) ?? 0
  const days = WEEKDAYS.map((weekday) => ({
    weekday,
    hours: Array.from({ length: HOURS_PER_DAY }, (_, hour) => ({
      hour,
      local_time: `${String(hour).padStart(2, "0")}:00`,
      average: averagePer(countOf(weekday, hour), weeks.length),
    })),
  }))
  // Monday 00:00 first, and only strictly more replaces the leader, so the
  // earlier weekday and hour wins a tie.
  const cells = days.flatMap(({ weekday, hours }) =>
    hours.map((cell) => ({
      weekday,
      cell,
      count: countOf(weekday, cell.hour),
    })),
  )
  const top = cells.reduce(
    (leader, candidate) =>
      candidate.count > leader.count ? candidate : leader,
    { ...cells[0], count: 0 },
  )
  return {
    period: { starts_at, ends_at },
    weeks,
    total: rows.reduce((sum, { count }) => sum + count, 0),
    days,
    busiest: top.count
      ? {
          weekday: top.weekday,
          local_time: top.cell.local_time,
          average: top.cell.average,
        }
      : null,
    // Selected by placement time, as placements: none is left out.
    exclusions: [],
  }
}
