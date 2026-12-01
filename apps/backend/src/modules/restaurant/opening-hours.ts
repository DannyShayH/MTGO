/** Local wall-clock minutes; an earlier closing time falls on the next day. */
export type OpeningHoursPeriod = {
  weekday: number
  opens_at: number
  closes_at: number
}

export type OpeningHoursProblem = {
  weekday: number
  /** Zero-based index among the submitted periods for this weekday. */
  period: number
  code:
    | "invalid_weekday"
    | "invalid_time"
    | "equal_times"
    | "too_many_periods"
    | "overlap"
}

/** Validate a whole week without consulting a clock or changing the input. */
export function validateOpeningHours(
  periods: OpeningHoursPeriod[],
): OpeningHoursProblem[] {
  const problems: OpeningHoursProblem[] = []
  const counts = new Map<number, number>()
  const valid: {
    start: number
    end: number
    weekday: number
    period: number
  }[] = []
  for (const entry of periods) {
    const period = counts.get(entry.weekday) ?? 0
    counts.set(entry.weekday, period + 1)
    const problem = (code: OpeningHoursProblem["code"]) =>
      problems.push({ weekday: entry.weekday, period, code })
    if (
      !Number.isInteger(entry.weekday) ||
      entry.weekday < 1 ||
      entry.weekday > 7
    ) {
      problem("invalid_weekday")
      continue
    }
    if (period >= 2) problem("too_many_periods")
    if (
      ![entry.opens_at, entry.closes_at].every(
        (time) =>
          Number.isInteger(time) && time >= 0 && time < 1440 && time % 15 === 0,
      )
    ) {
      problem("invalid_time")
      continue
    }
    if (entry.opens_at === entry.closes_at) {
      problem("equal_times")
      continue
    }
    const start = (entry.weekday - 1) * 1440 + entry.opens_at
    valid.push({
      start,
      end: start + ((entry.closes_at - entry.opens_at + 1440) % 1440),
      weekday: entry.weekday,
      period,
    })
  }
  const week = 7 * 1440
  for (let i = 0; i < valid.length; i++) {
    for (let j = i + 1; j < valid.length; j++) {
      const a = valid[i]
      const b = valid[j]
      if (
        [-week, 0, week].some(
          (shift) => a.start < b.end + shift && b.start + shift < a.end,
        )
      ) {
        problems.push({ weekday: b.weekday, period: b.period, code: "overlap" })
      }
    }
  }
  return problems
}
