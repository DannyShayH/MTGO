import {
  measurementEnvironment,
  summarizeReads,
  timeLatestFinalizationRun,
} from "../read-timing"

const read = (ms: number, status = 200) => ({ ms, status })

describe("summarizeReads", () => {
  it("reports the nearest-rank p50, p95 and max and the share within the target", () => {
    // 20 reads of 100, 200, ... 2000 ms, then one of 2500 ms.
    const reads = [
      ...Array.from({ length: 20 }, (_, index) => read((index + 1) * 100)),
      read(2500),
    ]

    expect(summarizeReads(reads, 2000)).toEqual({
      requests: 21,
      failed: 0,
      within_target: "95.2%",
      p50_ms: 1100,
      p95_ms: 2000,
      max_ms: 2500,
      met: true,
      failures: [],
    })
  })

  it("groups failed reads by status and error, most frequent first (#328)", () => {
    const reads = [
      read(10),
      { ms: 10_500, status: 500, error: "Timed-out acquiring lock." },
      { ms: 10_400, status: 500, error: "Timed-out acquiring lock." },
      { ms: 30, status: 401 },
      { ms: 10_600, status: 500, error: "Timed-out acquiring lock." },
    ]

    expect(summarizeReads(reads, 2000)).toMatchObject({
      failed: 4,
      failures: [
        { status: 500, error: "Timed-out acquiring lock.", count: 3 },
        { status: 401, error: null, count: 1 },
      ],
    })
  })

  /** `within` reads of 1999 ms, the rest of 2001 ms, and `failed` 409s of 10 ms. */
  const mix = (total: number, within: number, failed = 0) => [
    ...Array.from({ length: within }, () => read(1999)),
    ...Array.from({ length: total - within - failed }, () => read(2001)),
    ...Array.from({ length: failed }, () => read(10, 409)),
  ]

  it.each([
    {
      reads: mix(1000, 950),
      within_target: "95.0%",
      met: true,
      reason: "DT R1, BVA: no failure, exactly 95% within the target",
    },
    {
      reads: mix(1000, 949),
      within_target: "94.9%",
      met: false,
      reason: "DT R2, BVA: no failure, just below 95% within the target",
    },
    {
      reads: mix(100, 99, 1),
      within_target: "99.0%",
      met: false,
      reason: "DT R3: one fast failed read misses the target despite 99%",
    },
    {
      reads: [read(2000)],
      within_target: "100.0%",
      met: true,
      reason: "BVA: a read of exactly the target duration is within it",
    },
    {
      reads: [],
      within_target: "0.0%",
      met: false,
      p50_ms: null,
      p95_ms: null,
      max_ms: null,
      reason: "EP: no reads are none within the target, without percentiles",
    },
  ])("met is $met: $reason", ({ reads, reason: _reason, ...expected }) => {
    expect(summarizeReads(reads, 2000)).toMatchObject(expected)
  })
})

describe("timeLatestFinalizationRun", () => {
  const stored = (month: string, cut_off_at: string, finalized_at: string) => ({
    month,
    cut_off_at: new Date(cut_off_at),
    finalized_at: new Date(finalized_at),
  })

  it("times each month of the latest run from the previous commit, oldest first", () => {
    const run = "2026-11-30T00:05:00.000Z"
    const months = [
      stored("2026-10", run, "2026-11-30T00:05:03.000Z"),
      stored("2026-08", "2026-09-08T00:05:00.000Z", "2026-09-08T00:05:00.400Z"),
      stored("2026-09", run, "2026-11-30T00:05:01.250Z"),
    ]

    expect(timeLatestFinalizationRun(months)).toEqual({
      cut_off_at: run,
      total_ms: 3000,
      months: [
        {
          month: "2026-09",
          finalized_at: "2026-11-30T00:05:01.250Z",
          ms: 1250,
        },
        {
          month: "2026-10",
          finalized_at: "2026-11-30T00:05:03.000Z",
          ms: 1750,
        },
      ],
    })
  })

  it("reports no run when no month is stored", () => {
    expect(timeLatestFinalizationRun([])).toBeNull()
  })
})

describe("measurementEnvironment", () => {
  it("names the staging release and worker mode it was measured on", () => {
    const environment = measurementEnvironment("http://backend:9000", {
      NODE_ENV: "production",
      MTOGO_RELEASE: "342fe071",
      STAGING_SPLIT_WORKER: "true",
    })

    expect(environment).toMatchObject({
      backend: "http://backend:9000",
      release: "342fe071",
      staging_split_worker: "true",
      node_env: "production",
    })
    expect(environment.node).toMatch(/^v\d+/)
    expect(environment.memory_gb).toBeGreaterThan(0)
  })

  it("reports no release or worker mode outside staging", () => {
    expect(
      measurementEnvironment("http://localhost:9000", {
        NODE_ENV: "development",
      }),
    ).toMatchObject({ release: null, staging_split_worker: null })
  })
})
