import type { OpeningHoursPeriod } from "../../modules/restaurant/opening-hours"
import {
  addCopenhagenDays,
  copenhagenDateOf,
  copenhagenParts,
  isoWeekday,
} from "../shared/copenhagen-time"

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const MINUTES_PER_DAY = 24 * 60

/**
 * The instant a Copenhagen wall-clock time happens on a `YYYY-MM-DD` date;
 * `minutes` may pass 1440 into the next day. A time in the missing spring
 * hour (02:00–03:00) happens at 03:00; a time in the repeated autumn hour
 * uses its first occurrence, in summer time.
 */
export function copenhagenLocalInstant(date: string, minutes: number) {
  const [year, month, day] = date.split("-").map(Number)
  const wall = Date.UTC(year, month - 1, day, 0, minutes)
  const shows = (instant: number) => {
    const local = copenhagenParts(new Date(instant))
    return (
      Date.UTC(
        local.year,
        local.month - 1,
        local.day,
        local.hour,
        local.minute,
      ) === wall
    )
  }
  // Summer time (UTC+2) first, so a repeated hour takes its first occurrence.
  const summer = wall - 2 * HOUR_MS
  if (shows(summer)) return new Date(summer)
  const winter = wall - HOUR_MS
  if (shows(winter)) return new Date(winter)
  // Neither offset shows this time: it is in the skipped hour, whose end,
  // 03:00 summer time, is the whole UTC hour the clocks jumped at.
  return new Date(Math.floor(winter / HOUR_MS) * HOUR_MS)
}

export type OpeningInterval = { opens_at: Date; closes_at: Date }

/**
 * Every opening of the week's periods on the Copenhagen days from `first`
 * to `last` (`YYYY-MM-DD`, inclusive), in time order. A period past midnight
 * belongs to the day it starts and closes on the next. Back-to-back periods
 * (one closing at the instant the next opens) are joined into one opening.
 */
export function openingIntervals(
  periods: OpeningHoursPeriod[],
  first: string,
  last: string,
): OpeningInterval[] {
  const intervals: OpeningInterval[] = []
  for (let date = first; date <= last; date = addCopenhagenDays(date, 1))
    intervals.push(...openingsOn(periods, date))
  intervals.sort((a, b) => a.opens_at.getTime() - b.opens_at.getTime())
  return joinBackToBack(intervals)
}

/**
 * The openings of the periods starting on one Copenhagen date. A period
 * wholly inside the skipped spring hour opens and closes at the same 03:00,
 * so it never opens and is left out.
 */
function openingsOn(periods: OpeningHoursPeriod[], date: string) {
  const weekday = isoWeekday(date)
  return periods
    .filter((period) => period.weekday === weekday)
    .map((period) => ({
      opens_at: copenhagenLocalInstant(date, period.opens_at),
      closes_at: copenhagenLocalInstant(
        date,
        period.closes_at > period.opens_at
          ? period.closes_at
          : period.closes_at + MINUTES_PER_DAY,
      ),
    }))
    .filter(({ opens_at, closes_at }) => closes_at > opens_at)
}

/** Openings in time order, with each one that starts as the previous closes joined to it. */
function joinBackToBack(intervals: OpeningInterval[]) {
  const joined: OpeningInterval[] = []
  for (const interval of intervals) {
    const previous = joined.at(-1)
    if (previous && previous.closes_at >= interval.opens_at) {
      if (interval.closes_at > previous.closes_at)
        previous.closes_at = interval.closes_at
    } else joined.push({ ...interval })
  }
  return joined
}

/** The openings around `now`: from yesterday, for a period past midnight, to a week ahead. */
function openingsAround(periods: OpeningHoursPeriod[], now: Date) {
  const today = copenhagenDateOf(now)
  return openingIntervals(
    periods,
    addCopenhagenDays(today, -1),
    addCopenhagenDays(today, 7),
  )
}

/** What the hours say at `now`: open from an opening, inclusive, to its closing, exclusive. */
export function scheduledStateAt(
  periods: OpeningHoursPeriod[],
  now: Date,
): "open" | "closed" {
  const time = now.getTime()
  return openingsAround(periods, now).some(
    ({ opens_at, closes_at }) =>
      opens_at.getTime() <= time && time < closes_at.getTime(),
  )
    ? "open"
    : "closed"
}

/** The first opening after `now`, exclusive; nothing without opening hours. */
export function nextOpeningAfter(
  periods: OpeningHoursPeriod[],
  now: Date,
): Date | null {
  const time = now.getTime()
  return (
    openingsAround(periods, now).find(
      ({ opens_at }) => opens_at.getTime() > time,
    )?.opens_at ?? null
  )
}

/** The next boundary after `now` where the scheduled state changes; nothing without opening hours. */
export function nextChangeAfter(
  periods: OpeningHoursPeriod[],
  now: Date,
): { kind: "open" | "closed"; at: Date } | null {
  const time = now.getTime()
  for (const { opens_at, closes_at } of openingsAround(periods, now)) {
    if (opens_at.getTime() > time) return { kind: "open", at: opens_at }
    if (closes_at.getTime() > time) return { kind: "closed", at: closes_at }
  }
  return null
}
