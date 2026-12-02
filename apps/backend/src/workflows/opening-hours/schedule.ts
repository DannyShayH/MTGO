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

export type Boundary = { kind: "open" | "closed"; at: Date }

/**
 * The most recent boundary at or before `now`: an opening or a closing where
 * the scheduled state changes. It looks back eight days, enough for a week
 * with a single period; nothing without opening hours.
 */
export function latestBoundaryAtOrBefore(
  periods: OpeningHoursPeriod[],
  now: Date,
): Boundary | null {
  const today = copenhagenDateOf(now)
  const time = now.getTime()
  let latest: Boundary | null = null
  for (const { opens_at, closes_at } of openingIntervals(
    periods,
    addCopenhagenDays(today, -8),
    today,
  )) {
    if (opens_at.getTime() <= time) latest = { kind: "open", at: opens_at }
    if (closes_at.getTime() <= time) latest = { kind: "closed", at: closes_at }
  }
  return latest
}

/**
 * The next change the hours will make to a Restaurant in its current state,
 * for Overview (spec story 20): the next closing while it is open, the next
 * opening while it is closed. A boundary that leaves it as it is, such as
 * the closing of a period it was closed by hand in, is skipped. An inactive
 * Restaurant never opens by itself, so it has none.
 */
export function nextChangeOf(
  restaurant: {
    periods: OpeningHoursPeriod[]
    is_active: boolean
    is_open: boolean
  },
  now: Date,
): Boundary | null {
  if (!restaurant.is_active) return null
  if (!restaurant.is_open) {
    const at = nextOpeningAfter(restaurant.periods, now)
    return at ? { kind: "open", at } : null
  }
  const time = now.getTime()
  const closing = openingsAround(restaurant.periods, now).find(
    ({ closes_at }) => closes_at.getTime() > time,
  )
  return closing ? { kind: "closed", at: closing.closes_at } : null
}

/** Whether a Restaurant takes part and is open: what a boundary changes. */
type RestaurantState = { is_active: boolean; is_open: boolean }

export type ApplyDecision =
  { change: "none" } | { change: "open" | "closed"; boundary_at: Date }

/**
 * Whether the hours change a Restaurant at `now` (spec decision 3). The
 * latest boundary applies only when it is newer than the latest History entry
 * of opening or participation, so a change by hand, an activation or an
 * applied change lasts until the next boundary. A boundary at or before
 * `settled_at` was settled by a save that left a change by hand in force, so
 * it does not apply either. A boundary missed during downtime still applies;
 * an opening never opens an inactive Restaurant, and the state it is already
 * in writes nothing.
 */
export function decideScheduledChange(
  restaurant: RestaurantState & {
    periods: OpeningHoursPeriod[]
    latest_entry_at: Date | null
    settled_at: Date | null
  },
  now: Date,
): ApplyDecision {
  const boundary = latestBoundaryAtOrBefore(restaurant.periods, now)
  if (!boundary) return { change: "none" }
  if (
    [restaurant.latest_entry_at, restaurant.settled_at].some(
      (at) => at && at.getTime() >= boundary.at.getTime(),
    )
  )
    return { change: "none" }
  return followBoundary(restaurant, boundary)
}

/**
 * The change a boundary makes: an opening never opens an inactive
 * Restaurant, and the state it is already in writes nothing.
 */
function followBoundary(
  restaurant: RestaurantState,
  boundary: Boundary,
): ApplyDecision {
  const opens = boundary.kind === "open"
  if (opens && !restaurant.is_active) return { change: "none" }
  if (restaurant.is_open === opens) return { change: "none" }
  return { change: boundary.kind, boundary_at: boundary.at }
}

/**
 * What saving hours does at `now` when no change by hand is in force under
 * the old hours (spec story 19, #298): the Restaurant takes the state the
 * saved hours say, at once. Unlike {@link decideScheduledChange} it ignores
 * the changes the old hours made after the latest boundary: a closing they
 * made at 14:00 must not hold the Restaurant closed under new hours that say
 * open at 15:00. A change by hand after that boundary, an activation
 * included, still lasts until the next boundary (spec decision 3, story 25),
 * also when these are the Restaurant's first hours.
 */
export function decideSavedHoursChange(
  restaurant: RestaurantState & {
    periods: OpeningHoursPeriod[]
    /** When the latest History entry of opening or participation was made by a person, its time. */
    by_hand_at: Date | null
  },
  now: Date,
): ApplyDecision {
  const boundary = latestBoundaryAtOrBefore(restaurant.periods, now)
  if (!boundary) return { change: "none" }
  const { by_hand_at } = restaurant
  if (by_hand_at && by_hand_at.getTime() >= boundary.at.getTime())
    return { change: "none" }
  return followBoundary(restaurant, boundary)
}

/**
 * Whether a change by hand holds the Restaurant at `now` under the hours it
 * has before a save (spec decision 3): its latest History entry of opening or
 * participation was made by a person and no boundary has passed since, nor
 * since a save that left it in force. Without hours there is no boundary for
 * it to last until, so nothing holds it and newly saved hours apply.
 */
export function changeByHandInForce(
  restaurant: {
    periods: OpeningHoursPeriod[]
    latest_entry: { occurred_at: Date; by_opening_hours: boolean } | null
    settled_at: Date | null
  },
  now: Date,
): boolean {
  const { latest_entry } = restaurant
  if (!latest_entry || latest_entry.by_opening_hours) return false
  const boundary = latestBoundaryAtOrBefore(restaurant.periods, now)
  if (!boundary) return false
  return [latest_entry.occurred_at, restaurant.settled_at].some(
    (at) => at && at.getTime() >= boundary.at.getTime(),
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
