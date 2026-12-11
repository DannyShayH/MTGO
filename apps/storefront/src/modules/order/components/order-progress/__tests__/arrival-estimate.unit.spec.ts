import { strict as assert } from "node:assert"
import { test } from "node:test"
import {
  elapsedSinceRead,
  lateCheckDelay,
  shownEstimate,
  shownEstimateIsLate,
} from "../arrival-estimate.ts"

const estimate = {
  status: "estimated" as const,
  earliest: "2026-12-05T17:35:00.000Z",
  latest: "2026-12-05T17:45:00.000Z",
  basis: "platform_defaults",
}
const cases = [
  {
    estimate,
    elapsed: 9_999,
    expected: false,
    reason: "BVA one millisecond before latest remains estimated",
  },
  {
    estimate,
    elapsed: 10_000,
    expected: false,
    reason: "BVA exactly latest remains estimated",
  },
  {
    estimate,
    elapsed: 10_001,
    expected: true,
    reason: "BVA one millisecond after latest is late",
  },
  {
    estimate: { ...estimate, status: "late" as const },
    elapsed: 0,
    expected: true,
    reason: "EP server already reports late",
  },
  {
    estimate: null,
    elapsed: 100_000,
    expected: false,
    reason: "EP no estimate",
  },
  {
    estimate: {
      status: "unavailable" as const,
      earliest: null,
      latest: null,
      basis: "platform_defaults",
    },
    elapsed: 100_000,
    expected: false,
    reason: "EP unavailable estimate",
  },
]
for (const { estimate, elapsed, expected, reason } of cases) {
  test(reason, () =>
    assert.equal(
      shownEstimateIsLate(estimate, "2026-12-05T17:44:50.000Z", elapsed),
      expected,
    ),
  )
}

test("elapsed time starts at read receipt even when the effect is delayed", () => {
  assert.equal(elapsedSinceRead(1_000, 11_001), 10_001)
  assert.equal(
    shownEstimateIsLate(
      estimate,
      "2026-12-05T17:44:50.000Z",
      elapsedSinceRead(1_000, 11_001),
    ),
    true,
  )
})

for (const { reason, shown, elapsed, expected } of [
  {
    reason: "EP an estimate whose window is still open is shown as read",
    shown: estimate,
    elapsed: 10_000,
    expected: estimate,
  },
  {
    reason: "BVA an estimate one millisecond past latest is shown as late",
    shown: estimate,
    elapsed: 10_001,
    expected: { ...estimate, status: "late" },
  },
  {
    reason: "EP an unavailable estimate never becomes late",
    shown: {
      status: "unavailable" as const,
      earliest: null,
      latest: null,
      basis: "platform_defaults",
    },
    elapsed: 100_000,
    expected: {
      status: "unavailable",
      earliest: null,
      latest: null,
      basis: "platform_defaults",
    },
  },
  {
    reason: "EP no estimate stays absent",
    shown: undefined,
    elapsed: 100_000,
    expected: undefined,
  },
])
  test(reason, () =>
    assert.deepEqual(
      shownEstimate(shown, "2026-12-05T17:44:50.000Z", elapsed),
      expected,
    ),
  )

for (const { reason, latest, elapsed, expected } of [
  {
    reason: "EP the check waits until one millisecond after latest",
    latest: "2026-12-05T17:45:00.000Z",
    elapsed: 4_000,
    expected: 6_001,
  },
  {
    reason: "EP a window that already closed is checked at once",
    latest: "2026-12-05T17:44:00.000Z",
    elapsed: 0,
    expected: 0,
  },
  {
    // 2_147_483_647 ms after the read, the check's extra millisecond included.
    reason: "BVA the longest wait a browser timer holds is kept",
    latest: "2026-12-30T14:16:13.646Z",
    elapsed: 0,
    expected: 2_147_483_647,
  },
  {
    reason: "BVA a wait one millisecond longer is capped",
    latest: "2026-12-30T14:16:13.647Z",
    elapsed: 0,
    expected: 2_147_483_647,
  },
  {
    reason: "BVA a wait one millisecond shorter is kept",
    latest: "2026-12-30T14:16:13.645Z",
    elapsed: 0,
    expected: 2_147_483_646,
  },
])
  test(reason, () =>
    assert.equal(
      lateCheckDelay(latest, "2026-12-05T17:44:50.000Z", elapsed),
      expected,
    ),
  )
