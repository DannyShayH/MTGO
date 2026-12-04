import { test } from "node:test"
import assert from "node:assert/strict"
import { historyTable, parseReports, summaryTable } from "./latency-report.mjs"

const report = (workload, p95, within1000, within1500 = 1, within2000 = 1) => ({
  workload,
  requests: 60,
  p50_ms: 400,
  p95_ms: p95,
  max_ms: p95 + 100,
  within: { 1000: within1000, 1500: within1500, 2000: within2000 },
})

test("reads JSON lines from several files and skips blank or broken lines", () => {
  const reports = parseReports([
    `${JSON.stringify(report("Menu browsing", 800, 1))}\n\n`,
    `not json\n${JSON.stringify(report("Partner Orders queue", 1200, 0.9))}\n`,
  ])
  assert.deepEqual(
    reports.map(({ workload }) => workload),
    ["Menu browsing", "Partner Orders queue"],
  )
})

test("summarizes one run with each limit's share and marks a share below 95%", () => {
  const table = summaryTable([
    report("Partner Orders queue", 1200, 0.9, 1, 1),
    report("Menu browsing", 800, 1),
  ])
  const lines = table.split("\n")
  assert.match(
    lines[0],
    /\| Workload \| Requests \| p50 \| p95 \| Max \| Within 1 s \| Within 1.5 s \| Within 2 s \|/,
  )
  // Sorted by workload; a share below 95% would fail at that limit.
  assert.match(
    lines[2],
    /^\| Menu browsing \| 60 \| 400 ms \| 800 ms \| 900 ms \| 100% \| 100% \| 100% \|$/,
  )
  assert.match(
    lines[3],
    /^\| Partner Orders queue \| 60 \| 400 ms \| 1200 ms \| 1300 ms \| \*\*90% \(below 95%\)\*\* \| 100% \| 100% \|$/,
  )
})

test("says so when a run recorded no latency checks", () => {
  assert.match(summaryTable([]), /No latency checks ran/)
})

test("counts, per workload over several runs, how many would fail at each limit", () => {
  const table = historyTable([
    [
      report("Menu browsing", 800, 1),
      report("Customer Order progress", 1900, 0.5, 0.8, 0.96),
    ],
    [
      report("Menu browsing", 1100, 0.9),
      report("Customer Order progress", 2300, 0.4, 0.7, 0.87),
    ],
    [report("Menu browsing", 700, 1)],
  ])
  const lines = table.split("\n")
  assert.match(
    lines[0],
    /\| Workload \| Runs \| p95 lowest \| p95 median \| p95 highest \| Fails at 1 s \| Fails at 1.5 s \| Fails at 2 s \|/,
  )
  assert.match(
    lines[2],
    /^\| Customer Order progress \| 2 \| 1900 ms \| 2100 ms \| 2300 ms \| 2 \| 2 \| 1 \|$/,
  )
  assert.match(
    lines[3],
    /^\| Menu browsing \| 3 \| 700 ms \| 800 ms \| 1100 ms \| 1 \| 0 \| 0 \|$/,
  )
})
