import type { Week } from "./data/opening-hours.ts"

/**
 * The body of a save of opening hours (#297). The read also returns the
 * Restaurant's next change (#275), and the save route refuses unknown fields,
 * so a week read and edited on the page is sent as its revision and periods only.
 */
export function openingHoursSaveBody(week: Week): string {
  return JSON.stringify({ revision: week.revision, periods: week.periods })
}
