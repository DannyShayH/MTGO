import { mkdtempSync, readdirSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { latencyReport, measureLatency, recordLatency } from "../latency-report"

/** 20 durations of 2000, 1900, ... 100 ms: slowest first, as requests may finish. */
const twenty = Array.from(
  { length: 20 },
  (_, index) => (index + 1) * 100,
).reverse()

describe("measureLatency", () => {
  it("gives the unrounded nearest-rank p50, p95 and max and the share within a limit", () => {
    const latency = measureLatency([...twenty, 2000.4])

    expect(latency).toMatchObject({ p50: 1100, p95: 2000, max: 2000.4 })
    // 2000.4 ms is over a two-second limit: the spec's assertion sees it.
    expect(latency.shareWithin(2000)).toBeCloseTo(20 / 21, 10)
    expect(latency.shareWithin(1000)).toBeCloseTo(10 / 21, 10)
  })

  it("does not reorder the durations it was given", () => {
    const durations = [300, 100, 200]
    measureLatency(durations)
    expect(durations).toEqual([300, 100, 200])
  })
})

describe("latencyReport", () => {
  it("reports rounded figures and the share within 1 s, 1.5 s, 2 s and 5 s", () => {
    expect(latencyReport("menu", [...twenty, 2500])).toEqual({
      workload: "menu",
      requests: 21,
      p50_ms: 1100,
      p95_ms: 2000,
      max_ms: 2500,
      within: { "1000": 0.476, "1500": 0.714, "2000": 0.952, "5000": 1 },
    })
  })

  it("reports no figures without requests", () => {
    expect(latencyReport("empty", [])).toEqual({
      workload: "empty",
      requests: 0,
      p50_ms: null,
      p95_ms: null,
      max_ms: null,
      within: { "1000": null, "1500": null, "2000": null, "5000": null },
    })
  })
})

describe("recordLatency", () => {
  it("appends the report as one JSON line to the report directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "latency-"))
    const log = jest.fn()

    recordLatency("menu", twenty, { dir, log })
    recordLatency("orders", [100], { dir, log })

    const [file] = readdirSync(dir)
    const lines = readFileSync(join(dir, file), "utf8").trim().split("\n")
    expect(lines.map((line) => JSON.parse(line).workload)).toEqual([
      "menu",
      "orders",
    ])
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("menu: 20 requests, p50 1000 ms, p95 1900 ms"),
    )
  })

  it("writes nothing without LATENCY_REPORT_DIR and still returns the figures", () => {
    // The ready flow sets it for the whole shard: this test must not add a
    // made-up workload to the run's real report (#320).
    const reportDir = process.env.LATENCY_REPORT_DIR
    delete process.env.LATENCY_REPORT_DIR
    const log = jest.fn()
    try {
      const latency = recordLatency("menu", twenty, { log })

      expect(latency.shareWithin(2000)).toBe(1)
      expect(log).toHaveBeenCalledTimes(1)
    } finally {
      if (reportDir !== undefined) process.env.LATENCY_REPORT_DIR = reportDir
    }
  })
})
