import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"

/**
 * The latency checks' measurements (#320). The HTTP specs that check
 * ADR-0014's response-time target (95% of requests within two seconds under
 * twenty simultaneous journeys) record their durations here. The specs keep
 * their own assertions; the report also gives the share within stricter
 * limits, so the ready flow shows what a stricter target would do, and
 * within five seconds, ADR-0014's Order submission target (#317).
 */

/** The limits every report gives the share within, in milliseconds. */
export const REPORTED_LIMITS_MS = [1000, 1500, 2000, 5000] as const

type Limit = `${(typeof REPORTED_LIMITS_MS)[number]}`

export type LatencyReport = {
  workload: string
  requests: number
  p50_ms: number | null
  p95_ms: number | null
  max_ms: number | null
  /** The share of requests within each limit, 0 to 1, three decimals. */
  within: Record<Limit, number | null>
}

/**
 * Unrounded nearest-rank figures of the durations, for a spec's own
 * assertion. Rounding is left to the report, so an assertion never passes
 * because a duration was rounded down.
 */
export function measureLatency(durations: number[]) {
  const sorted = [...durations].sort((a, b) => a - b)
  const at = (share: number) =>
    sorted.length
      ? sorted[
          Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)
        ]
      : Number.NaN
  return {
    requests: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: at(1),
    /** The share of requests that took at most `limitMs`. */
    shareWithin: (limitMs: number) =>
      sorted.length
        ? sorted.filter((duration) => duration <= limitMs).length /
          sorted.length
        : 0,
  }
}

/** The durations as the ready flow reports them: rounded, with every limit. */
export function latencyReport(
  workload: string,
  durations: number[],
): LatencyReport {
  const latency = measureLatency(durations)
  const has = latency.requests > 0
  const ms = (value: number) => (has ? Math.round(value) : null)
  return {
    workload,
    requests: latency.requests,
    p50_ms: ms(latency.p50),
    p95_ms: ms(latency.p95),
    max_ms: ms(latency.max),
    within: Object.fromEntries(
      REPORTED_LIMITS_MS.map((limit) => [
        `${limit}`,
        has ? Math.round(latency.shareWithin(limit) * 1000) / 1000 : null,
      ]),
    ) as LatencyReport["within"],
  }
}

/**
 * Logs a workload's figures and, when `LATENCY_REPORT_DIR` is set (the
 * ready flow sets it), appends its report as one JSON line to a file of
 * this process, so Jest's `--silent` cannot hide it and parallel workers
 * never write the same file. Returns the unrounded figures for the spec's
 * assertion.
 */
export function recordLatency(
  workload: string,
  durations: number[],
  {
    dir = process.env.LATENCY_REPORT_DIR,
    log = console.info,
  }: { dir?: string; log?: (line: string) => void } = {},
) {
  const report = latencyReport(workload, durations)
  log(
    `${workload}: ${report.requests} requests, p50 ${report.p50_ms} ms, ` +
      `p95 ${report.p95_ms} ms, max ${report.max_ms} ms, ` +
      REPORTED_LIMITS_MS.map((limit) => {
        const share = report.within[String(limit) as Limit] ?? 0
        return `${Math.round(share * 100)}% within ${limit} ms`
      }).join(", "),
  )
  if (dir) {
    mkdirSync(dir, { recursive: true })
    appendFileSync(
      join(dir, `latency-${process.pid}.jsonl`),
      `${JSON.stringify(report)}\n`,
    )
  }
  return measureLatency(durations)
}
