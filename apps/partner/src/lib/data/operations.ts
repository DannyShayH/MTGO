import "server-only"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { FetchError } from "@medusajs/js-sdk"
import { PARTNER_TOKEN_COOKIE, sdk } from "@lib/config"
import { log } from "@lib/logger"
import { sessionEndedCode } from "./staff"
import {
  DEFAULT_RANGE,
  type OperationsRange,
  type PeriodUnit,
  type RangePeriod,
} from "@lib/operations-range"

/** A range of time: from `starts_at`, inclusive, to `ends_at`, exclusive. */
export type Period = { starts_at: string; ends_at: string }

export type OpenOrderStage =
  | "awaiting_acceptance"
  | "accepted_or_preparing"
  | "ready_unassigned"
  | "assigned_not_picked_up"
  | "picked_up"

export type CancellationCategory =
  | "restaurant_rejected"
  | "acceptance_timeout"
  | "customer_cancelled"
  | "unassigned_timeout"
  | "operator_cancelled"

export type UnfulfilledCause = CancellationCategory | "delivery_failed"
export type CauseGroup = "customer" | "restaurant" | "mtogo"

export type ProcessingExclusionReason =
  "no_placement_time" | "no_handover_time" | "scheduled_order"

export type ProcessingTime = {
  period: Period
  included: number
  /** Whole seconds; null when no Order is included, never zero. */
  average_seconds: number | null
  exclusions: { reason: ProcessingExclusionReason; count: number }[]
}

/** Busy hours (#269): ISO weekdays, 1 for Monday to 7 for Sunday. */
export type BusyHours = {
  period: Period
  /** The four complete ISO weeks, oldest first. */
  weeks: RangePeriod[]
  total: number
  days: {
    weekday: number
    hours: { hour: number; local_time: string; average: number }[]
  }[]
  /** The weekday and hour with the most placements, the earlier on a tie. */
  busiest: { weekday: number; local_time: string; average: number } | null
}

/**
 * The staff member's own Restaurant's operations (#264), as
 * `GET /partner/restaurants/:id/operations` returns them: the operator's
 * definitions, without Full refunds, attention items, Delivery transit time
 * or the Customer rating.
 */
export type RestaurantOperations = {
  as_of: string
  scope: { type: "restaurant"; restaurant_id: string }
  open_orders: {
    period: { at: string }
    total: number
    stages: { stage: OpenOrderStage; count: number }[]
  }
  placements: {
    period: Period
    total: number
    cancelled: {
      total: number
      categories: { category: CancellationCategory; count: number }[]
    }
  }
  orders_per_hour: {
    period: Period
    total: number
    hours: {
      starts_at: string
      local_time: string
      utc_offset: string
      is_current: boolean
      count: number
    }[]
  }
  /** Each complete Copenhagen period of the chosen range (#268). */
  placements_per_day: {
    range: OperationsRange
    unit: PeriodUnit
    period: Period
    total: number
    periods: (RangePeriod & { count: number })[]
    /** The total divided by the number of periods, to one decimal (ADR-0015). */
    average_per_period: number
  }
  /** Average placements per weekday and Copenhagen hour over 4 complete ISO weeks (#269). */
  busy_hours: BusyHours
  processing_time: ProcessingTime & {
    /** Whole percent; negative is faster. Null without both averages. */
    change_from_previous_7_days_percent: number | null
    previous_7_days_average_seconds: number | null
  }
  /** Processing time over the same range, one average per period (#268). */
  times_per_day: {
    range: OperationsRange
    unit: PeriodUnit
    period: Period
    processing_time: ProcessingTime
    periods: (RangePeriod & {
      processing_time: { included: number; average_seconds: number | null }
    })[]
  }
  unfulfilled_orders: {
    period: Period
    placed: number
    ended: number
    unfulfilled: number
    rate_percent: number | null
    causes: { cause: UnfulfilledCause; group: CauseGroup; count: number }[]
    groups: { group: CauseGroup; count: number }[]
    exclusions: { reason: "still_open"; count: number }[]
  }
}

/**
 * Ends the session when access ended; another Restaurant or a withheld
 * Feature is "not_found", and any other failure is logged and returned as
 * `null`, so the page shows a failed read instead of quiet zeros.
 */
export async function retrieveRestaurantOperations(
  restaurant_id: string,
  range: OperationsRange = DEFAULT_RANGE,
): Promise<RestaurantOperations | "not_found" | null> {
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  try {
    return await sdk.client.fetch<RestaurantOperations>(
      `/partner/restaurants/${encodeURIComponent(restaurant_id)}/operations`,
      {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
        // The seven days need no query, so the default read is unchanged.
        ...(range !== DEFAULT_RANGE && { query: { range } }),
      },
    )
  } catch (error) {
    const code = sessionEndedCode(error)
    if (code) redirect(`/session-ended?code=${code}`)
    if (error instanceof FetchError && error.status === 404) return "not_found"
    log("upstream.request.failed", {
      route: "/partner/restaurants/:id/operations",
      method: "GET",
      status: error instanceof FetchError ? error.status : undefined,
    })
    return null
  }
}
