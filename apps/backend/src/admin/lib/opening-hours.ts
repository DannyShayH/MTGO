/** One opening period as the Admin Restaurant detail returns it: ISO weekday and minutes after Copenhagen midnight (#276). */
export type OpeningHoursPeriod = {
  weekday: number
  opens_at: number
  closes_at: number
}

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
]

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

const COPENHAGEN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "long",
  hourCycle: "h23",
})

/** The Copenhagen date, weekday name and clock time of an instant. */
function copenhagenClockOf(instant: Date) {
  const parts = COPENHAGEN.formatToParts(instant)
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? ""
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    weekday: part("weekday"),
    time: `${part("hour")}:${part("minute")}`,
  }
}

/** The ISO weekday (1 is Monday) it is in Copenhagen at an instant. */
export const copenhagenWeekday = (now: Date) =>
  WEEKDAYS.indexOf(copenhagenClockOf(now).weekday) + 1

/**
 * When the hours next open or close a Restaurant, in Copenhagen time:
 * "opens today at 11:00", "closes tomorrow at 02:00" or "opens Monday at 11:00".
 */
export function nextChangeLabel(
  change: { kind: "open" | "closed"; at: string },
  now: Date,
) {
  const verb = change.kind === "open" ? "opens" : "closes"
  const at = copenhagenClockOf(new Date(change.at))
  const today = copenhagenClockOf(now)
  // Calendar arithmetic on the Copenhagen date, so a 23- or 25-hour DST day counts as one.
  const next = new Date(`${today.date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const tomorrow = next.toISOString().slice(0, 10)
  let day = at.weekday
  if (at.date === today.date) day = "today"
  else if (at.date === tomorrow) day = "tomorrow"
  return `${verb} ${day} at ${at.time}`
}

/**
 * The seven days from Monday, each "Closed" or its periods in time order
 * (ADR-0018: English only). A period past midnight stays under the day it
 * starts, as staff entered it, and says "(next day)".
 */
export function openingHoursWeek(periods: OpeningHoursPeriod[]) {
  return WEEKDAYS.map((day, index) => {
    const periodsOfDay = periods
      .filter(({ weekday }) => weekday === index + 1)
      .sort((a, b) => a.opens_at - b.opens_at)
    return {
      day,
      hours: periodsOfDay.length
        ? periodsOfDay
            .map(
              ({ opens_at, closes_at }) =>
                `${clock(opens_at)}–${clock(closes_at)}${closes_at < opens_at ? " (next day)" : ""}`,
            )
            .join(", ")
        : "Closed",
    }
  })
}

/**
 * Who a History entry names: a scheduled opening or closing names no person,
 * so its actor is the Restaurant's opening hours (#275); anyone else by the
 * name recorded at the time.
 */
export const historyActorLabel = ({
  actor_type,
  actor_name,
}: {
  actor_type: string
  actor_id: string
  actor_name: string
}) => (actor_type === "opening_hours" ? "Opening hours" : actor_name)

/**
 * Open or Closed, with when the opening hours change that next:
 * "Closed · opens today at 11:00". Without a scheduled change, the state alone.
 */
export function availabilityLabel(
  restaurant: {
    is_open: boolean
    next_change?: { kind: "open" | "closed"; at: string }
  },
  now: Date,
) {
  const state = restaurant.is_open ? "Open" : "Closed"
  return restaurant.next_change
    ? `${state} · ${nextChangeLabel(restaurant.next_change, now)}`
    : state
}
