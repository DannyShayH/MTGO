export const FINANCE_TIMEZONE = "Europe/Copenhagen"

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/

/** Whether a value is a real `YYYY-MM` calendar month. */
export const isCalendarMonth = (value: string) => MONTH_PATTERN.test(value)

// Built once: creating a formatter costs far more than using one, and the
// opening-hours rules call this many times per read (#274).
const COPENHAGEN_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: FINANCE_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})

const HOUR_MS = 60 * 60 * 1000
/** Enough for over a year of hours; emptied when full, so it cannot grow. */
const CACHED_HOURS = 10_000
const offsetOfHour = new Map<number, number>()

/** The wall clock at an instant, from the time zone data. */
const wallClock = (instant: Date) => {
  const parts = COPENHAGEN_FORMAT.formatToParts(instant)
  const part = (type: string) =>
    Number(parts.find((entry) => entry.type === type)?.value)
  return Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  )
}

/**
 * Copenhagen's offset from UTC, in milliseconds, for the UTC hour an instant
 * falls in. The clocks change on a whole UTC hour, so one hour has one
 * offset, and formatting it once serves every later read (#330).
 */
const hourOffset = (instant: Date) => {
  const start = Math.floor(instant.getTime() / HOUR_MS) * HOUR_MS
  const known = offsetOfHour.get(start)
  if (known !== undefined) return known
  // Throws on an invalid date, as formatting one does.
  const offset = wallClock(new Date(start)) - start
  if (offsetOfHour.size >= CACHED_HOURS) offsetOfHour.clear()
  offsetOfHour.set(start, offset)
  return offset
}

export const copenhagenParts = (instant: Date) => {
  const local = new Date(instant.getTime() + hourOffset(instant))
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
  }
}

/** The Copenhagen calendar month an instant falls in, as `YYYY-MM`. */
export function copenhagenMonthOf(instant: Date | string) {
  const { year, month } = copenhagenParts(new Date(instant))
  return `${year}-${String(month).padStart(2, "0")}`
}

/** The Copenhagen calendar date an instant falls on, as `YYYY-MM-DD`. */
export function copenhagenDateOf(instant: Date | string) {
  const { year, month, day } = copenhagenParts(new Date(instant))
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** The instant of Copenhagen midnight starting the given day. */
export function copenhagenMidnight(year: number, month: number, day = 1) {
  // Copenhagen changes its offset at 02:00/03:00 on a Sunday, never at
  // midnight, so the offset at a UTC guess for the same date is exact.
  const guess = Date.UTC(year, month - 1, day)
  const local = copenhagenParts(new Date(guess))
  const asUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  )
  return new Date(guess - (asUtc - guess))
}

/**
 * A month's period: from its Copenhagen start, inclusive, to the next
 * month's start, exclusive.
 */
export function copenhagenMonthPeriod(month: string) {
  const [year, number] = month.split("-").map(Number)
  return {
    starts_at: copenhagenMidnight(year, number),
    ends_at:
      number === 12
        ? copenhagenMidnight(year + 1, 1)
        : copenhagenMidnight(year, number + 1),
  }
}

/** Copenhagen's offset from UTC at an instant, in minutes (60 or 120). */
export function copenhagenOffsetMinutes(instant: Date) {
  const local = copenhagenParts(instant)
  const asUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  )
  return Math.round(
    (asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60000,
  )
}

/** Copenhagen's offset from UTC at an instant: `+01:00` or `+02:00`. */
export function copenhagenUtcOffset(instant: Date) {
  const hours = copenhagenOffsetMinutes(instant) / 60
  return `+${String(hours).padStart(2, "0")}:00`
}

/** The Copenhagen calendar date `days` after (or before) a `YYYY-MM-DD` date. */
export function addCopenhagenDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

/** The instant of Copenhagen midnight starting a `YYYY-MM-DD` date. */
export function copenhagenDayStart(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return copenhagenMidnight(year, month, day)
}

/** The ISO weekday of a `YYYY-MM-DD` date: 1 for Monday to 7 for Sunday. */
export function isoWeekday(date: string) {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7
}

/** The Monday starting the ISO week a `YYYY-MM-DD` date falls in. */
export function isoWeekStart(date: string) {
  return addCopenhagenDays(date, 1 - isoWeekday(date))
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The ISO week a `YYYY-MM-DD` date falls in, as `YYYY-Www`. The week
 * belongs to the year of its Thursday, so 28 December 2026 to 3 January
 * 2027 is `2026-W53`.
 */
export function isoWeekOf(date: string) {
  const thursday = addCopenhagenDays(isoWeekStart(date), 3)
  const year = Number(thursday.slice(0, 4))
  const [, month, day] = thursday.split("-").map(Number)
  const dayOfYear =
    (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / DAY_MS
  const week = Math.floor(dayOfYear / 7) + 1
  return `${year}-W${String(week).padStart(2, "0")}`
}

/** The first day of the calendar month `months` after a `YYYY-MM-DD` date's. */
export function addCopenhagenMonths(date: string, months: number) {
  const [year, month] = date.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1 + months, 1))
    .toISOString()
    .slice(0, 10)
}
