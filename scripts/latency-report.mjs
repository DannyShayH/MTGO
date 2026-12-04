#!/usr/bin/env node
/**
 * The latency checks' measurements in the ready flow (#320). Each HTTP spec
 * that checks ADR-0014's response-time target writes one JSON line per
 * workload (apps/backend/src/lib/latency-report.ts) when LATENCY_REPORT_DIR
 * is set. The browsing checks pass at 95% within two seconds; these tables
 * show what stricter limits would have done. The 5 s column is ADR-0014's
 * Order submission target (#317).
 *
 *   node scripts/latency-report.mjs summary <dir>     one run, as Markdown
 *   node scripts/latency-report.mjs history [runs]    the last ready runs (15)
 *
 * `history` downloads the `latency-report-*` artifacts of the last ready
 * runs with the gh CLI (kept 30 days).
 */
import { execFileSync } from "node:child_process"
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { resolveExecutable } from "./resolve-executable.mjs"

const LIMITS = [
  ["1000", "1 s"],
  ["1500", "1.5 s"],
  ["2000", "2 s"],
  ["5000", "5 s"],
]
/** ADR-0014: the share of requests that must be within the limit. */
const TARGET_SHARE = 0.95

/** The reports in JSON-line texts; blank or unreadable lines are skipped. */
export function parseReports(texts) {
  return texts
    .flatMap((text) => text.split("\n"))
    .filter((line) => line.trim())
    .flatMap((line) => {
      try {
        const report = JSON.parse(line)
        return report && typeof report.workload === "string" ? [report] : []
      } catch {
        return []
      }
    })
}

const byWorkload = (a, b) => a.workload.localeCompare(b.workload)
const ms = (value) =>
  value === null || value === undefined ? "-" : `${value} ms`
const share = (value) => {
  if (value === null || value === undefined) return "-"
  const percent = `${Math.round(value * 100)}%`
  return value < TARGET_SHARE ? `**${percent} (below 95%)**` : percent
}
const row = (cells) => `| ${cells.join(" | ")} |`
const header = (cells) =>
  [row(cells), row(cells.map((_, index) => (index ? "---:" : "---")))].join(
    "\n",
  )

/** One run's workloads as a Markdown table. */
export function summaryTable(reports) {
  if (!reports.length) return "No latency checks ran in this run."
  return [
    header([
      "Workload",
      "Requests",
      "p50",
      "p95",
      "Max",
      ...LIMITS.map(([, label]) => `Within ${label}`),
    ]),
    ...[...reports]
      .sort(byWorkload)
      .map((report) =>
        row([
          report.workload,
          report.requests,
          ms(report.p50_ms),
          ms(report.p95_ms),
          ms(report.max_ms),
          ...LIMITS.map(([limit]) => share(report.within?.[limit])),
        ]),
      ),
  ].join("\n")
}

const median = (sorted) => {
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]
    : Math.round((sorted[middle - 1] + sorted[middle]) / 2)
}

/**
 * Several runs' workloads: per workload the runs that measured it, the p95
 * range and how many runs would have failed at each limit (fewer than 95%
 * of the requests within it).
 */
export function historyTable(runs) {
  const workloads = new Map()
  for (const reports of runs)
    for (const report of reports) {
      const seen = workloads.get(report.workload) ?? []
      seen.push(report)
      workloads.set(report.workload, seen)
    }
  if (!workloads.size) return "No latency reports found."
  return [
    header([
      "Workload",
      "Runs",
      "p95 lowest",
      "p95 median",
      "p95 highest",
      ...LIMITS.map(([, label]) => `Fails at ${label}`),
    ]),
    ...[...workloads.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([workload, reports]) => {
        const p95 = reports
          .map(({ p95_ms }) => p95_ms)
          .filter((value) => typeof value === "number")
          .sort((a, b) => a - b)
        return row([
          workload,
          reports.length,
          ms(p95[0]),
          ms(p95.length ? median(p95) : null),
          ms(p95[p95.length - 1]),
          ...LIMITS.map(
            ([limit]) =>
              reports.filter(
                ({ within }) =>
                  typeof within?.[limit] === "number" &&
                  within[limit] < TARGET_SHARE,
              ).length,
          ),
        ])
      }),
  ].join("\n")
}

/** Every `.jsonl` file's text under `dir`, at any depth. */
function readReportFiles(dir) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  return entries.flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return readReportFiles(path)
    return name.endsWith(".jsonl") ? [readFileSync(path, "utf8")] : []
  })
}

function summary(dir) {
  process.stdout.write(
    [
      "## Latency checks (#320)",
      "",
      "Twenty simultaneous journeys per workload. The browsing checks pass at 95% within 2 s (ADR-0014). Order submission's target is every submission within 5 s; its check enforces 10 s until #326. The other columns are information only.",
      "",
      summaryTable(parseReports(readReportFiles(dir))),
      "",
    ].join("\n"),
  )
}

/** gh at a fixed path, so the child process does not search PATH (S4036). */
function runGh(args, options = {}) {
  return execFileSync(resolveExecutable("gh"), args, {
    encoding: "utf8",
    ...options,
  })
}

/**
 * The reports of the last `count` completed ready runs, one list per run that
 * measured anything. A run without `latency-report-*` artifacts (from before
 * #320, or expired) is skipped.
 */
export function collectHistory(count, gh = runGh) {
  const runs = JSON.parse(
    gh([
      "run",
      "list",
      "--workflow",
      "on_ready.yml",
      "--status",
      "completed",
      "--limit",
      String(count),
      "--json",
      "databaseId",
    ]),
  )
  const root = mkdtempSync(join(tmpdir(), "latency-history-"))
  const measured = []
  try {
    for (const { databaseId } of runs) {
      const dir = join(root, String(databaseId))
      try {
        gh(
          [
            "run",
            "download",
            String(databaseId),
            "--pattern",
            "latency-report-*",
            "--dir",
            dir,
          ],
          { stdio: "ignore" },
        )
      } catch {
        continue
      }
      const reports = parseReports(readReportFiles(dir))
      if (reports.length) measured.push(reports)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
  return { runs: runs.length, measured }
}

function history(count) {
  const { runs, measured } = collectHistory(count)
  process.stdout.write(
    `Latency checks over ${measured.length} of the last ${runs} ready runs:\n\n${historyTable(measured)}\n`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, argument] = process.argv.slice(2)
  if (command === "summary" && argument) summary(argument)
  else if (command === "history") history(Number(argument) || 15)
  else {
    process.stderr.write(
      "Usage: node scripts/latency-report.mjs summary <dir> | history [runs]\n",
    )
    process.exit(2)
  }
}
