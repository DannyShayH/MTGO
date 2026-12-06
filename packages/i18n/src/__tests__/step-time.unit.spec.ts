import { test } from "node:test"
import assert from "node:assert/strict"
import { formatStepTime } from "../customer-order-detail.ts"

test("EP: a step of the day of the read shows its time alone", () => {
  const at = "2026-12-06T19:47:00.000Z"
  const asOf = "2026-12-06T20:10:00.000Z"
  assert.equal(formatStepTime(at, asOf, "da"), "20:47")
  assert.equal(formatStepTime(at, asOf, "en"), "20:47")
})

test("EP: a step of an earlier day keeps its date", () => {
  const at = "2026-11-28T13:39:00.000Z"
  const asOf = "2026-12-06T20:10:00.000Z"
  assert.equal(formatStepTime(at, asOf, "da"), "28. nov. 2026 14:39")
  assert.equal(formatStepTime(at, asOf, "en"), "28 Nov 2026 14:39")
})

test("BVA: the day changes at midnight in Copenhagen, not in UTC", () => {
  // 22:59 and 23:00 UTC are 23:59 and 00:00 in Copenhagen in winter.
  const asOf = "2026-12-06T23:05:00.000Z"
  assert.equal(
    formatStepTime("2026-12-06T22:59:00.000Z", asOf, "en"),
    "6 Dec 2026 23:59",
  )
  assert.equal(formatStepTime("2026-12-06T23:00:00.000Z", asOf, "en"), "00:00")
})
