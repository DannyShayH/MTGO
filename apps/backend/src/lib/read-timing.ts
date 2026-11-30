/**
 * Summaries for the population checks that time reads under simultaneous
 * journeys (#235, #243) and the finalization run they report (#243). Pure,
 * so the checks' reported figures have tests.
 */

/** One timed request: its HTTP status and duration. */
export type TimedRead = { status: number; ms: number }

/** The share of reads that must answer 200 within the target (95%). */
const TARGET_SHARE = 0.95

/** The nearest-rank percentile of ascending durations, rounded; none without reads. */
const percentile = (sorted: number[], share: number) =>
  sorted.length
    ? Math.round(
        sorted[
          Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)
        ],
      )
    : null

/**
 * How many reads answered 200 within `targetMs`, nearest-rank p50 and p95
 * and the maximum. The target is met when nothing failed and at least 95%
 * of the reads were within it; without reads it is not met.
 */
export function summarizeReads(reads: TimedRead[], targetMs: number) {
  const sorted = reads.map(({ ms }) => ms).sort((a, b) => a - b)
  const failed = reads.filter(({ status }) => status !== 200).length
  const within = reads.filter(
    ({ status, ms }) => status === 200 && ms <= targetMs,
  ).length
  const share = reads.length ? within / reads.length : 0
  return {
    requests: reads.length,
    failed,
    within_target: `${(100 * share).toFixed(1)}%`,
    p50_ms: percentile(sorted, 0.5),
    p95_ms: percentile(sorted, 0.95),
    max_ms: percentile(sorted, 1),
    met: reads.length > 0 && failed === 0 && share >= TARGET_SHARE,
  }
}

/** A stored Bonus month's run times, as `bonus_month` records them. */
export type StoredFinalization = {
  month: string
  cut_off_at: Date
  finalized_at: Date
}

/**
 * The latest finalization run's duration per month, oldest first. A run
 * stores its start as every month's `cut_off_at` and each month's commit as
 * its `finalized_at`, and finalizes oldest first, so a month took from the
 * previous month's commit, or the run's start, to its own. None when no
 * month is stored.
 */
export function timeLatestFinalizationRun(months: StoredFinalization[]) {
  if (!months.length) return null
  const start = Math.max(...months.map(({ cut_off_at }) => +cut_off_at))
  const run = months
    .filter(({ cut_off_at }) => +cut_off_at === start)
    .sort((a, b) => a.month.localeCompare(b.month))
  let previous = start
  return {
    cut_off_at: new Date(start).toISOString(),
    total_ms: +run[run.length - 1].finalized_at - start,
    months: run.map(({ month, finalized_at }) => {
      const ms = +finalized_at - previous
      previous = +finalized_at
      return { month, finalized_at: finalized_at.toISOString(), ms }
    }),
  }
}
