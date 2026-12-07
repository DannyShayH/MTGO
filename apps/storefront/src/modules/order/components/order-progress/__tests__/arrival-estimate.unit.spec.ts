import { strict as assert } from "node:assert"
import { test } from "node:test"
import { elapsedSinceRead, shownEstimateIsLate } from "../arrival-estimate.ts"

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
