import type { IFlagRouter } from "@medusajs/framework/feature-flags"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import OpeningHoursFeatureFlag from "../../feature-flags/opening-hours"
import type { OpeningHoursPeriod } from "../../modules/restaurant/opening-hours"
import { nextChangeOf, nextOpeningAfter } from "./schedule"

/** Whether opening hours are released (ADR-0022): read once per request. */
export const isOpeningHoursReleased = (container: MedusaContainer) =>
  container
    .resolve<IFlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
    .isFeatureEnabled(OpeningHoursFeatureFlag.key)

/** The week in weekday and opening order; a past-midnight period stays under the weekday it starts. */
export function presentOpeningHoursWeek(periods: OpeningHoursPeriod[]) {
  return periods
    .map(({ weekday, opens_at, closes_at }) => ({
      weekday,
      opens_at,
      closes_at,
    }))
    .sort((a, b) => a.weekday - b.weekday || a.opens_at - b.opens_at)
}

/**
 * What Customers see of a Restaurant's opening hours (#274): the week and,
 * while it is active and closed, its next opening. A Restaurant without
 * opening hours gets neither field, so it looks exactly as before.
 */
export function customerOpeningHours(
  restaurant: {
    is_active: boolean
    is_open: boolean
    opening_hours_periods?: OpeningHoursPeriod[] | null
  },
  now: Date,
) {
  const periods = restaurant.opening_hours_periods
  if (!periods?.length) return {}
  const opening_hours = presentOpeningHoursWeek(periods)
  const next =
    restaurant.is_active && !restaurant.is_open
      ? nextOpeningAfter(opening_hours, now)
      : null
  return {
    opening_hours,
    ...(next ? { next_opening_at: next.toISOString() } : {}),
  }
}

/**
 * The next change the hours will make, for the Open/Closed switch on
 * Overview (spec story 20). A Restaurant without opening hours, or one the
 * hours will not change, gets no field.
 */
export function partnerNextChange(
  restaurant: {
    is_active: boolean
    is_open: boolean
    opening_hours_periods?: OpeningHoursPeriod[] | null
  },
  now: Date,
) {
  const periods = restaurant.opening_hours_periods
  if (!periods?.length) return {}
  const next = nextChangeOf({ ...restaurant, periods }, now)
  return next
    ? { next_change: { kind: next.kind, at: next.at.toISOString() } }
    : {}
}
