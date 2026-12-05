import type { AttentionType } from "./attention-types"

/** How the page names the Restaurants its figures describe (#264). */
export type ScopeWording = {
  /** "All Restaurants", or the chosen Restaurant's name, to start a sentence. */
  label: string
  /** "across all Restaurants", or "at <name>", to end one. */
  across: string
}

/** All Restaurants without a choice, else the chosen Restaurant by name. */
export const scopeWording = (restaurantName: string | null): ScopeWording =>
  restaurantName
    ? { label: restaurantName, across: `at ${restaurantName}` }
    : { label: "All Restaurants", across: "across all Restaurants" }

/** The operations read (#54) as `GET /admin/operations` returns it. */
export type OpenOrderStage =
  | "awaiting_acceptance"
  | "accepted_or_preparing"
  | "ready_unassigned"
  | "assigned_not_picked_up"
  | "picked_up"

/** A range of time: from `starts_at`, inclusive, to `ends_at`, exclusive. */
export type Period = { starts_at: string; ends_at: string }

export type CancellationCategory =
  | "restaurant_rejected"
  | "acceptance_timeout"
  | "customer_cancelled"
  | "unassigned_timeout"
  | "operator_cancelled"

export type CancelledPlacements = {
  total: number
  categories: { category: CancellationCategory; count: number }[]
}

/** One Copenhagen clock hour of the Orders per hour chart. */
export type PlacementHour = {
  starts_at: string
  /** The Copenhagen clock time the hour starts at, as `HH:00`. */
  local_time: string
  utc_offset: string
  /** The current hour, counted up to the calculation moment. */
  is_current: boolean
  count: number
}

export type Operations = {
  /** The one moment every figure was calculated for. */
  as_of: string
  scope: { type: "platform" } | { type: "restaurant"; restaurant_id: string }
  open_orders: {
    period: { at: string }
    total: number
    stages: { stage: OpenOrderStage; count: number }[]
    exclusions: { reason: string; count: number }[]
  }
  /** Open Orders without a Delivery agent, and those waiting over 10 min (#260). */
  unassigned_deliveries: {
    period: { at: string }
    total: number
    waiting_over_ten_minutes: number
    exclusions: { reason: string; count: number }[]
  }
  /** Raised, unresolved attention items by type, as the deliveries page lists them. */
  attention: {
    period: { at: string }
    total: number
    types: (
      | {
          type: "unassigned"
          count: number
          /** Of these, the Orders counted as waiting over 10 minutes. */
          waiting_unassigned_orders: number
        }
      | { type: Exclude<AttentionType, "unassigned">; count: number }
    )[]
    exclusions: { reason: string; count: number }[]
  }
  /** Full refunds still owed, as the Refunds page lists them. */
  full_refunds: {
    period: { at: string }
    total: number
    pending: number
    failed: number
    exclusions: { reason: string; count: number }[]
  }
  /** Orders placed in the last 24 hours, cancelled ones included (#261). */
  placements: {
    period: Period
    total: number
    cancelled: CancelledPlacements
    exclusions: { reason: string; count: number }[]
  }
  /** Placements in each of the last 24 Copenhagen clock hours, oldest first. */
  orders_per_hour: {
    period: Period
    total: number
    hours: PlacementHour[]
    exclusions: { reason: string; count: number }[]
  }
  /** Placements in each complete Copenhagen period of the chosen range (#267). */
  placements_per_day: {
    range: OperationsRange
    unit: PeriodUnit
    period: Period
    total: number
    periods: (RangePeriod & { count: number })[]
    /** The total divided by the number of periods, to one decimal (ADR-0015). */
    average_per_period: number
    exclusions: { reason: string; count: number }[]
  }
  /** Average placements per weekday and Copenhagen hour over 4 complete ISO weeks (#269). */
  busy_hours: BusyHours
  /** Placement to handover, for Orders handed over in the last 24 hours (#262). */
  processing_time: ComparedTimeMeasure<ProcessingExclusionReason>
  /** Pickup to handover, for the same Orders (#262). */
  delivery_transit_time: ComparedTimeMeasure<TransitExclusionReason>
  /** Both times over the same range as the placements (#262, #267). */
  times_per_day: {
    range: OperationsRange
    unit: PeriodUnit
    period: Period
    processing_time: TimeMeasure<ProcessingExclusionReason>
    delivery_transit_time: TimeMeasure<TransitExclusionReason>
    /** Oldest first; a period without handovers has no average. */
    periods: (RangePeriod & {
      processing_time: DayAverage
      delivery_transit_time: DayAverage
    })[]
  }
  /** Of the Orders placed in the last 24 hours, those ended without handover (#263). */
  unfulfilled_orders: {
    period: Period
    placed: number
    ended: number
    unfulfilled: number
    /** Unfulfilled of ended, to one decimal; null while none has ended. */
    rate_percent: number | null
    /** Every cause, Customer first, then Restaurant, then MTOGO. */
    causes: { cause: UnfulfilledCause; group: CauseGroup; count: number }[]
    groups: { group: CauseGroup; count: number }[]
    /** The Orders still open: in neither number of the rate. */
    exclusions: { reason: "still_open"; count: number }[]
  }
  /** #51's platform-wide experience rating for its last 30 days (#263). */
  customer_rating: {
    period: Period & { key: "last_30_days" }
    /** One decimal, 1 to 5; null without ratings, never zero. */
    average: number | null
    count: number
    exclusions: { reason: string; count: number }[]
  } | null
}

export type CauseGroup = "customer" | "restaurant" | "mtogo"
export type UnfulfilledCause = CancellationCategory | "delivery_failed"

/**
 * Every cause of an Unfulfilled Order in the one order the page shows them:
 * Customer first, then Restaurant, then MTOGO. The cancellations under
 * Orders placed and the Unfulfilled chart list them alike, so the same
 * number sits in the same place in both.
 */
export const CAUSE_ORDER: readonly UnfulfilledCause[] = [
  "customer_cancelled",
  "restaurant_rejected",
  "acceptance_timeout",
  "unassigned_timeout",
  "operator_cancelled",
  "delivery_failed",
]

/**
 * Operator wording for each cause, shared by every list of causes. "Failed"
 * names only the delivery outcome (GLOSSARY: Unfulfilled Order).
 */
export const causeLabels: Record<UnfulfilledCause, string> = {
  customer_cancelled: "Customer cancelled",
  restaurant_rejected: "Restaurant rejected",
  acceptance_timeout: "Restaurant did not accept in time",
  unassigned_timeout: "No Delivery agent in time",
  operator_cancelled: "MTOGO operator cancelled",
  delivery_failed: "Delivery failed",
}

/** Rows that name a cause, in `CAUSE_ORDER`. */
export const inCauseOrder = <Row extends { category: UnfulfilledCause }>(
  rows: Row[],
) =>
  [...rows].sort(
    (a, b) => CAUSE_ORDER.indexOf(a.category) - CAUSE_ORDER.indexOf(b.category),
  )

export const causeGroupLabels: Record<CauseGroup, string> = {
  customer: "Customer",
  restaurant: "Restaurant",
  mtogo: "MTOGO",
}

/** A rate as people read it: "10%", "66.7%", or null while there is none. */
export const formatRate = (percent: number | null) =>
  percent === null
    ? null
    : `${percent.toLocaleString("en-GB", { maximumFractionDigits: 1 })}%`

/** An average rating to one decimal, "4.0", or null without ratings. */
export const formatRating = (average: number | null) =>
  average === null ? null : average.toFixed(1)

/** One Copenhagen period's average time and the Orders it includes. */
export type DayAverage = { included: number; average_seconds: number | null }

/** A last-24-hours time with its change from the previous seven days. */
export type ComparedTimeMeasure<Reason extends string = string> =
  TimeMeasure<Reason> & {
    /** Whole percent; negative is faster. Null without both averages. */
    change_from_previous_7_days_percent: number | null
    /** The previous seven days' average it compares with, whatever the range. */
    previous_7_days_average_seconds: number | null
  }

export type ProcessingExclusionReason =
  "no_placement_time" | "no_handover_time" | "scheduled_order"
export type TransitExclusionReason = "no_pickup_time"
export type ExclusionReason = ProcessingExclusionReason | TransitExclusionReason

/** An average time with the Orders it includes and those it left out, by reason. */
export type TimeMeasure<Reason extends string = string> = {
  period: Period
  included: number
  /** Whole seconds; null when no Order is included, never zero. */
  average_seconds: number | null
  exclusions: { reason: Reason; count: number }[]
}

/**
 * Each hour's name in the chart and its table: the Copenhagen clock time,
 * with the UTC offset when that time occurs twice (the night the clocks go
 * back) and "so far" for the current hour.
 */
export const hourLabels = (hours: PlacementHour[]) =>
  hours.map(({ local_time, utc_offset, is_current }) => {
    const isRepeated =
      hours.filter((other) => other.local_time === local_time).length > 1
    const notes = [isRepeated && utc_offset, is_current && "so far"].filter(
      Boolean,
    )
    return notes.length ? `${local_time} (${notes.join(", ")})` : local_time
  })

/**
 * The hour with the most placements, named as in the chart (the earlier one
 * on a tie), or null when none was placed.
 */
export const peakHour = (hours: PlacementHour[]) => {
  const labels = hourLabels(
    hours.map((hour) => ({ ...hour, is_current: false })),
  )
  let peak: { label: string; count: number } | null = null
  for (const [index, { count }] of hours.entries())
    if (count > (peak?.count ?? 0)) peak = { label: labels[index], count }
  return peak
}

/** A Copenhagen date as a weekday and day, such as "Wed 21 Oct". */
export const formatDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T00:00:00Z`))

/** The complete periods the page looks back over (#267), 7 days by default. */
export type OperationsRange = "7_days" | "30_days" | "12_weeks" | "12_months"
export type PeriodUnit = "day" | "week" | "month"

/** One period of a range: its first and last Copenhagen date, and its ISO week. */
export type RangePeriod = {
  starts_on: string
  ends_on: string
  iso_week: string | null
}

/**
 * Each range's periods and names. The backend keeps its own table of units
 * and counts (`workflows/operations-monitoring/volume.ts`): the Admin bundle
 * cannot import backend code.
 */
const RANGE_WORDING: Record<
  OperationsRange,
  {
    label: string
    unit: PeriodUnit
    count: number
    /** The footer row of the range's averages. */
    total: string
    /** The average the captions name, "with the seven-day average". */
    averageName: string
  }
> = {
  "7_days": {
    label: "7 days",
    unit: "day",
    count: 7,
    total: "Seven days",
    averageName: "seven-day average",
  },
  "30_days": {
    label: "30 days",
    unit: "day",
    count: 30,
    total: "30 days",
    averageName: "30-day average",
  },
  "12_weeks": {
    label: "12 weeks",
    unit: "week",
    count: 12,
    total: "12 weeks",
    averageName: "12-week average",
  },
  "12_months": {
    label: "12 months",
    unit: "month",
    count: 12,
    total: "12 months",
    averageName: "12-month average",
  },
}

/** What the page shows with no range chosen: the previous seven days. */
export const DEFAULT_RANGE: OperationsRange = "7_days"

/** Each kind of period on the Copenhagen calendar, as captions name it. */
const PER_COPENHAGEN_PERIOD: Record<PeriodUnit, string> = {
  day: "per Copenhagen day",
  week: "per ISO week",
  month: "per Copenhagen month",
}

/** The ranges in the order the selector offers them. */
export const OPERATIONS_RANGES = Object.keys(RANGE_WORDING) as OperationsRange[]

/** The range in the address, `?range=`, or 7 days for none or an unknown one. */
export const rangeFromAddress = (value: string | null): OperationsRange =>
  value && value in RANGE_WORDING ? (value as OperationsRange) : DEFAULT_RANGE

/** How the page names a range, its periods and the average per period. */
export const rangeWording = (range: OperationsRange) => {
  const { label, unit, count, total, averageName } = RANGE_WORDING[range]
  return {
    label,
    title: `Previous ${label}`,
    unit,
    per: `per ${unit}`,
    perCopenhagen: PER_COPENHAGEN_PERIOD[unit],
    each: `a ${unit}`,
    count,
    total,
    averageName,
    complete: unit === "week" ? "complete ISO weeks" : `complete ${unit}s`,
  }
}

const dateOf = (date: string) => new Date(`${date}T00:00:00Z`)
const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(
    dateOf(date),
  )
const weekNumber = (period: RangePeriod) =>
  Number(period.iso_week?.split("-W")[1])
const weekYear = (period: RangePeriod) => period.iso_week?.split("-W")[0]

/**
 * A period named in full, as its table row: "Sun 25 Oct", "Week 53, 28 Dec
 * 2026 – 3 Jan 2027" or "February 2026".
 */
export const periodLabel = (period: RangePeriod, unit: PeriodUnit) => {
  if (unit === "week") {
    const edge = { day: "numeric", month: "short", year: "numeric" } as const
    return `Week ${weekNumber(period)}, ${formatDate(period.starts_on, edge)} – ${formatDate(period.ends_on, edge)}`
  }
  if (unit === "month")
    return formatDate(period.starts_on, { month: "long", year: "numeric" })
  return formatDay(period.starts_on)
}

/**
 * A period named briefly, as the first or last of a range in a heading:
 * "Sun 25 Oct", "week 53, 2026" or "Feb 2026".
 */
export const periodSpan = (period: RangePeriod, unit: PeriodUnit) => {
  if (unit === "week") return `week ${weekNumber(period)}, ${weekYear(period)}`
  if (unit === "month")
    return formatDate(period.starts_on, { month: "short", year: "numeric" })
  return formatDay(period.starts_on)
}

/** "Sun 25 Oct – Sat 31 Oct", the first and last period of a range. */
export const rangeSpan = (periods: RangePeriod[], unit: PeriodUnit) =>
  `${periodSpan(periods[0], unit)} – ${periodSpan(periods.at(-1)!, unit)}`

/**
 * A bar's axis tick and the note under it: the weekday over the date for 7
 * days, the day of the month over the month for 30, the ISO week over its
 * Monday, or the month over its year.
 */
export const periodTick = (
  period: RangePeriod,
  unit: PeriodUnit,
  count: number,
): { tick: string; notes: string[] } => {
  const { starts_on } = period
  if (unit === "week")
    return {
      tick: `W${weekNumber(period)}`,
      notes: [formatDate(starts_on, { day: "numeric", month: "short" })],
    }
  if (unit === "month")
    return {
      tick: formatDate(starts_on, { month: "short" }),
      notes: [formatDate(starts_on, { year: "numeric" })],
    }
  if (count > 7)
    return {
      tick: formatDate(starts_on, { day: "numeric" }),
      notes: [formatDate(starts_on, { month: "short" })],
    }
  const [weekday, ...day] = formatDay(starts_on).split(" ")
  return { tick: weekday, notes: [day.join(" ")] }
}

/** A Copenhagen day and time to the minute, as a period's edge: "27 Nov, 08:06". */
export const formatPeriodEdge = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Copenhagen",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value))

/** Operator wording for each stage, in the order work moves through them. */
export const openOrderStageLabels: Record<OpenOrderStage, string> = {
  awaiting_acceptance: "Awaiting acceptance",
  accepted_or_preparing: "Accepted or preparing",
  ready_unassigned: "Ready, no agent",
  assigned_not_picked_up: "Agent assigned, not picked up",
  picked_up: "Picked up, not handed over",
}

/** A Copenhagen date and time to the second, as the calculation moment. */
export const formatCalculatedAt = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Copenhagen",
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value))

/** Operator wording for why an Order was left out of a time measure. */
export const exclusionReasonLabels: Record<ExclusionReason, string> = {
  no_placement_time: "no placement time",
  no_handover_time: "no handover time",
  no_pickup_time: "no pickup time",
  scheduled_order: "scheduled for later",
}

/**
 * A time to the whole minute as people say it: "53 min", "2 h 3 min" or
 * "2 h". Null when there is no average: no Order included is never zero.
 */
export const formatDuration = (seconds: number | null) => {
  if (seconds === null) return null
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

/**
 * The last 24 hours against the previous seven days, in words and a tone:
 * a shorter time is faster (good), a longer one slower. The text carries the
 * meaning, so the tone is never the only signal.
 */
export const changeSummary = (
  percent: number | null,
  previousSeconds: number | null,
): { text: string; tone: "faster" | "slower" | "same" | "none" } => {
  const previous = formatDuration(previousSeconds)
  if (percent === null || previous === null)
    return { text: "No previous 7 days to compare with", tone: "none" }
  const against = `the 7-day average of ${previous}`
  if (percent === 0) return { text: `Same as ${against}`, tone: "same" }
  return percent < 0
    ? { text: `${-percent}% faster than ${against}`, tone: "faster" }
    : { text: `${percent}% slower than ${against}`, tone: "slower" }
}

/**
 * The Orders a time measure left out, as one line, largest reason first:
 * "1 excluded: no placement time", "3 excluded: 2 no pickup time, 1 no
 * handover time", or "None excluded".
 */
export const exclusionSummary = (
  exclusions: { reason: ExclusionReason; count: number }[],
) => {
  const present = exclusions
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
  const total = present.reduce((sum, { count }) => sum + count, 0)
  if (total === 0) return "None excluded"
  const reasons =
    present.length === 1
      ? exclusionReasonLabels[present[0].reason]
      : present
          .map(
            ({ reason, count }) => `${count} ${exclusionReasonLabels[reason]}`,
          )
          .join(", ")
  return `${total} excluded: ${reasons}`
}

/** ISO weekdays, 1 for Monday to 7 for Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** Busy hours (#269) as the operations read gives them. */
export type BusyHours = {
  period: Period
  /** The four complete ISO weeks, oldest first. */
  weeks: RangePeriod[]
  total: number
  /** Monday to Sunday, each with its 24 Copenhagen clock hours. */
  days: {
    weekday: IsoWeekday
    hours: { hour: number; local_time: string; average: number }[]
  }[]
  /** The weekday and hour with the most placements, the earlier on a tie. */
  busiest: { weekday: IsoWeekday; local_time: string; average: number } | null
  exclusions: { reason: string; count: number }[]
}

/** A weekday as the heatmap rows and the headline name it, "Fri". */
export const WEEKDAY_SHORT: Record<IsoWeekday, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
}

/** A weekday in full, as the table under the heatmap names it. */
export const WEEKDAY_LONG: Record<IsoWeekday, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
}

/** An average to one decimal, "14.2", "0.0" for an hour without Orders. */
export const formatAverage = (value: number) =>
  value.toLocaleString("en-GB", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

/**
 * The four weeks Busy hours covers, as its section names them: "week 44 –
 * week 47, 2026", or with both years across a year end.
 */
export const busyWeeksSpan = (weeks: RangePeriod[]) => {
  const [firstYear, first] = weeks[0].iso_week!.split("-W")
  const [lastYear, last] = weeks.at(-1)!.iso_week!.split("-W")
  return firstYear === lastYear
    ? `week ${Number(first)} – week ${Number(last)}, ${lastYear}`
    : `week ${Number(first)}, ${firstYear} – week ${Number(last)}, ${lastYear}`
}

/** The Busy hours headline: the busiest weekday and hour, or no Orders. */
export const busiestText = (busiest: BusyHours["busiest"]) =>
  busiest
    ? `Busiest: ${WEEKDAY_SHORT[busiest.weekday]} ${busiest.local_time}, ${formatAverage(busiest.average)} Orders on average`
    : "No Orders in these 4 weeks"
