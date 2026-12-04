import type { OpeningHoursPeriod } from "../../modules/restaurant/opening-hours"
import {
  addCopenhagenDays,
  copenhagenDateOf,
  copenhagenParts,
} from "../shared/copenhagen-time"
import { openingIntervals } from "./schedule"

const MINUTE = 60_000
const DELIVERY_LEAD_MS = 60 * MINUTE
const RELEASE_LEAD_MS = 45 * MINUTE

/** Scheduled work becomes available 45 minutes before its requested time. */
export function releaseTime(
  acceptedAt: Date,
  requestedDeliveryAt: Date | null,
): Date {
  return new Date(
    Math.max(
      acceptedAt.getTime(),
      requestedDeliveryAt
        ? requestedDeliveryAt.getTime() - RELEASE_LEAD_MS
        : acceptedAt.getTime(),
    ),
  )
}

/** Qualifying instants on today's Copenhagen quarter-hour grid. */
export function offeredDeliveryTimes(
  periods: OpeningHoursPeriod[],
  now: Date,
): Date[] {
  const date = copenhagenDateOf(now)
  const intervals = openingIntervals(periods, addCopenhagenDays(date, -1), date)
  const [year, month, day] = date.split("-").map(Number)
  const result: Date[] = []
  for (let minutes = 0; minutes < 1440; minutes += 15) {
    const wall = Date.UTC(year, month - 1, day, 0, minutes)
    const candidates = [60, 120]
      .map((offset) => new Date(wall - offset * MINUTE))
      .filter((instant) => {
        const local = copenhagenParts(instant)
        return (
          local.year === year &&
          local.month === month &&
          local.day === day &&
          local.hour * 60 + local.minute === minutes
        )
      })
    if (candidates.length !== 1) continue
    const instant = candidates[0]
    if (instant.getTime() < now.getTime() + DELIVERY_LEAD_MS) continue
    if (
      intervals.some(
        ({ opens_at, closes_at }) => instant > opens_at && instant <= closes_at,
      )
    )
      result.push(instant)
  }
  return result
}
