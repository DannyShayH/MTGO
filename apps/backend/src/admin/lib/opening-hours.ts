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

/**
 * The seven days from Monday, each "Closed" or its periods in time order
 * (ADR-0018: English only). A period past midnight stays under the day it
 * starts, as staff entered it.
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
                `${clock(opens_at)}–${clock(closes_at)}`,
            )
            .join(", ")
        : "Closed",
    }
  })
}
