/**
 * Summaries for the population checks that time reads under simultaneous
 * journeys (#235, #243) and the finalization run they report (#243), and the
 * environment they were measured in (#316). Pure apart from reading the
 * host, so the checks' reported figures have tests.
 */
import os from "node:os"

/**
 * One timed request: its HTTP status and duration, and for a failed one
 * the error it answered with, if any.
 */
export type TimedRead = { status: number; ms: number; error?: string }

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

/** The failed reads by status and error, most frequent first (#328). */
function failuresOf(reads: TimedRead[]) {
  const counts = new Map<
    string,
    { status: number; error: string | null; count: number }
  >()
  for (const { status, error } of reads)
    if (status !== 200) {
      const key = JSON.stringify([status, error ?? null])
      const cause = counts.get(key) ?? {
        status,
        error: error ?? null,
        count: 0,
      }
      cause.count++
      counts.set(key, cause)
    }
  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.status - b.status,
  )
}

/**
 * How many reads answered 200 within `targetMs`, nearest-rank p50 and p95
 * and the maximum, and what the failed ones answered. The target is met
 * when nothing failed and at least 95% of the reads were within it;
 * without reads it is not met.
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
    failures: failuresOf(reads),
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

/**
 * Where a check was measured, for its report: the backend it timed, the
 * release and the staging Droplet's worker mode (both null outside staging,
 * #316), and the host the check itself runs on.
 */
export function measurementEnvironment(
  backend: string,
  env: Record<string, string | undefined> = process.env,
) {
  return {
    backend,
    release: env.MTOGO_RELEASE ?? null,
    staging_split_worker: env.STAGING_SPLIT_WORKER ?? null,
    node_env: env.NODE_ENV ?? null,
    node: process.version,
    platform: `${os.type()} ${os.release()}`,
    cpus: `${os.cpus().length} x ${os.cpus()[0]?.model ?? "unknown"}`,
    memory_gb: Math.round(os.totalmem() / 2 ** 30),
  }
}
