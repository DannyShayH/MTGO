/**
 * The Ratings page address (#249): one of the backend's statistics periods.
 * The last 30 days is the default, and an unknown value falls back to it.
 * The last 12 months is the period of the rating Customers see (#284).
 */

export const RATINGS_PERIODS = [
  "last_30_days",
  "previous_month",
  "last_12_months",
  "all_time",
] as const

export type RatingsPeriod = (typeof RATINGS_PERIODS)[number]

export function parseRatingsPeriod(
  params: Record<string, string | string[] | undefined>,
): RatingsPeriod {
  const period = params.period
  return RATINGS_PERIODS.find((key) => key === period) ?? "last_30_days"
}

export const ratingsHref = (period: RatingsPeriod) =>
  period === "last_30_days" ? "/ratings" : `/ratings?period=${period}`
