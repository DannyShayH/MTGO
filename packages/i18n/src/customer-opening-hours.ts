import { formatText } from "./format.ts"
import type { Locale } from "./locale.ts"
import { OPENING_HOURS_TEXT } from "./opening-hours.ts"

/** Customer text about a Restaurant's opening hours (#274). Times are Copenhagen's. */
export const CUSTOMER_OPENING_HOURS_TEXT = {
  da: {
    opens_today: "Åbner kl. {time}",
    opens_on_day: "Åbner {weekday} kl. {time}",
    today: "I dag {hours}",
    closed_today: "Lukket i dag",
    see_week: "Se åbningstider",
    week_title: "Åbningstider",
    closed: OPENING_HOURS_TEXT.da.closed,
    weekdays: OPENING_HOURS_TEXT.da.weekdays,
  },
  en: {
    opens_today: "Opens at {time}",
    opens_on_day: "Opens {weekday} at {time}",
    today: "Today {hours}",
    closed_today: "Closed today",
    see_week: "See opening hours",
    week_title: "Opening hours",
    closed: OPENING_HOURS_TEXT.en.closed,
    weekdays: OPENING_HOURS_TEXT.en.weekdays,
  },
} as const

const COPENHAGEN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
})
const WEEKDAY_NUMBERS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
}

/** The Copenhagen date, ISO weekday and clock time of an instant. */
function copenhagenClockOf(instant: Date) {
  const parts = COPENHAGEN.formatToParts(instant)
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? ""
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday: WEEKDAY_NUMBERS[part("weekday")],
    time: `${part("hour")}:${part("minute")}`,
  }
}

/** Minutes after midnight as a 24-hour clock: 660 is "11:00". */
const formatClockMinutes = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

/** An instant as "kl. 11:00" text: the time alone today, the weekday and time on any other day. */
function changeText(
  locale: Locale,
  at: string,
  now: Date,
  today: string,
  onDay: string,
) {
  const change = copenhagenClockOf(new Date(at))
  if (change.date === copenhagenClockOf(now).date)
    return formatText(today, { time: change.time })
  const weekday = OPENING_HOURS_TEXT[locale].weekdays[change.weekday - 1]
  return formatText(onDay, {
    time: change.time,
    weekday: locale === "da" ? weekday.toLocaleLowerCase("da") : weekday,
  })
}

/**
 * When a closed Restaurant opens, for its card: the time alone for an
 * opening later today, the weekday and time for any other day.
 */
export function nextOpeningText(locale: Locale, at: string, now: Date) {
  const text = CUSTOMER_OPENING_HOURS_TEXT[locale]
  return changeText(locale, at, now, text.opens_today, text.opens_on_day)
}

/**
 * The next change the opening hours will make, next to the Open/Closed
 * switch on the partner Overview (#275): "Lukker kl. 22:00" / "Closes at
 * 22:00", or an opening as Customers read it.
 */
export function nextChangeText(
  locale: Locale,
  change: { kind: "open" | "closed"; at: string },
  now: Date,
) {
  if (change.kind === "open") return nextOpeningText(locale, change.at, now)
  const text = OPENING_HOURS_TEXT[locale]
  return changeText(
    locale,
    change.at,
    now,
    text.closes_today,
    text.closes_on_day,
  )
}

/** One opening period as the store reads return it: ISO weekday and minutes after Copenhagen midnight. */
export type CustomerOpeningPeriod = {
  weekday: number
  opens_at: number
  closes_at: number
}

/** One weekday's periods in time order, as "11:00–14:00, 17:00–22:00"; empty when closed. */
function hoursOfDay(periods: CustomerOpeningPeriod[], weekday: number) {
  return periods
    .filter((period) => period.weekday === weekday)
    .sort((a, b) => a.opens_at - b.opens_at)
    .map(
      ({ opens_at, closes_at }) =>
        `${formatClockMinutes(opens_at)}–${formatClockMinutes(closes_at)}`,
    )
    .join(", ")
}

/** Today's periods for the menu header, or that the Restaurant is closed today. */
export function todaysHoursText(
  locale: Locale,
  periods: CustomerOpeningPeriod[],
  now: Date,
) {
  const text = CUSTOMER_OPENING_HOURS_TEXT[locale]
  const hours = hoursOfDay(periods, copenhagenClockOf(now).weekday)
  return hours ? formatText(text.today, { hours }) : text.closed_today
}

/**
 * The seven days from Monday, each "Closed" or its periods in time order. A
 * period past midnight stays under the day it starts, as staff entered it.
 */
export function openingHoursWeek(
  locale: Locale,
  periods: CustomerOpeningPeriod[],
  now: Date,
) {
  const text = CUSTOMER_OPENING_HOURS_TEXT[locale]
  const today = copenhagenClockOf(now).weekday
  return text.weekdays.map((day, index) => ({
    day,
    hours: hoursOfDay(periods, index + 1) || text.closed,
    isToday: index + 1 === today,
  }))
}
