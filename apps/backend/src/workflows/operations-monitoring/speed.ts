import type { TransitTimeCounts } from "../../modules/delivery/service"
import type { ProcessingTimeCounts } from "../../modules/order-operation/service"
import {
  DEFAULT_RANGE,
  previousRange,
  type OperationsRange,
  type Period,
} from "./volume"

/** Why an Order was left out of a time measure (#262, #304). */
export type ExclusionReason =
  | "no_placement_time"
  | "no_handover_time"
  | "no_pickup_time"
  | "scheduled_order"

const excluded = (reason: ExclusionReason, count: number) => ({
  reason,
  count,
})

/** The database average to whole seconds; no Order included is no average. */
const wholeSeconds = (value: number | null) =>
  value === null ? null : Math.round(value)

/**
 * Order processing time (ADR-0015): placement to handover for Orders handed
 * over in the period, as an average over the Orders included. An Order
 * missing either time is excluded by reason, never counted as zero, and so
 * is a Scheduled Order, which waits for its requested time (#304); each
 * reason is named, zero when none.
 */
export const processingTimeFigure = (
  counts: ProcessingTimeCounts,
  period: Period,
) => ({
  period,
  included: counts.included,
  average_seconds: wholeSeconds(counts.average_seconds),
  exclusions: [
    excluded("no_placement_time", counts.no_placement_time),
    excluded("no_handover_time", counts.no_handover_time),
    excluded("scheduled_order", counts.scheduled_order),
  ],
})

/**
 * Delivery transit time (ADR-0015): pickup to handover for the Orders handed
 * over in the same period, so kitchen delays read apart from delivery delays.
 * A delivery without a recorded pickup is excluded, never counted as zero.
 */
export const transitTimeFigure = (
  counts: TransitTimeCounts,
  period: Period,
) => ({
  period,
  included: counts.included,
  average_seconds: wholeSeconds(counts.average_seconds),
  exclusions: [excluded("no_pickup_time", counts.no_pickup_time)],
})

/**
 * How much the last 24 hours' average differs from the previous seven
 * days', as a whole percentage: negative is faster, positive slower. Null
 * when either has no average, so a missing base is never read as a change.
 */
export const changePercent = (
  current: number | null,
  previous: number | null,
) =>
  current === null || !previous
    ? null
    : Math.round(((current - previous) / previous) * 100) || 0

/** One period's average, as the database grouped it by its first Copenhagen date. */
export type PeriodAverage = {
  starts_on: string
  included: number
  average_seconds: number | null
}

const periodAverage = (rows: PeriodAverage[], startsOn: string) => {
  const row = rows.find((candidate) => candidate.starts_on === startsOn)
  return {
    included: row?.included ?? 0,
    average_seconds: wholeSeconds(row?.average_seconds ?? null),
  }
}

/**
 * Order processing time over the complete Copenhagen periods of a range
 * (#262, #267), the same periods as the placements: the average over every
 * Order handed over in them, with exclusions, and each day's, ISO week's or
 * month's own average for the trend. A period without handovers has no
 * average, never zero.
 */
export const processingPerDayFigure = (
  counts: {
    processing: PeriodAverage[]
    processingTotal: ProcessingTimeCounts
  },
  now: Date,
  chosen: OperationsRange = DEFAULT_RANGE,
) => {
  const { range, unit, periods, ...period } = previousRange(now, chosen)
  return {
    range,
    unit,
    period,
    processing_time: processingTimeFigure(counts.processingTotal, period),
    periods: periods.map((rangePeriod) => ({
      ...rangePeriod,
      processing_time: periodAverage(counts.processing, rangePeriod.starts_on),
    })),
  }
}

/**
 * `processingPerDayFigure` with Delivery transit time over the same periods
 * (#262, #267), which only operators see (#264).
 */
export const timesPerDayFigure = (
  counts: {
    processing: PeriodAverage[]
    transit: PeriodAverage[]
    processingTotal: ProcessingTimeCounts
    transitTotal: TransitTimeCounts
  },
  now: Date,
  chosen: OperationsRange = DEFAULT_RANGE,
) => {
  const { range, unit, period, processing_time, periods } =
    processingPerDayFigure(counts, now, chosen)
  return {
    range,
    unit,
    period,
    processing_time,
    delivery_transit_time: transitTimeFigure(counts.transitTotal, period),
    periods: periods.map((each) => ({
      ...each,
      delivery_transit_time: periodAverage(counts.transit, each.starts_on),
    })),
  }
}
