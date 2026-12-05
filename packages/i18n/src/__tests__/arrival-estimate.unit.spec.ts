import { test } from "node:test"
import assert from "node:assert/strict"
import { arrivalEstimateText } from "../customer-order-detail.ts"

const estimated = {
  status: "estimated",
  earliest: "2026-12-05T17:35:00.000Z",
  latest: "2026-12-05T17:50:00.000Z",
  basis: "platform_defaults",
} as const

test("EP: an estimated window reads as a time range on the Copenhagen clock, in the timeline's language", () => {
  assert.equal(
    arrivalEstimateText(estimated, "da"),
    "Forventet ankomst 18:35–18:50",
  )
  assert.equal(
    arrivalEstimateText(estimated, "en"),
    "Estimated arrival 18:35–18:50",
  )
})

test("BVA: a window across the night clocks go back reads forwards on the Copenhagen clock", () => {
  // 25 October 2026: 00:55 UTC is 02:55 CEST, 02:05 UTC is 03:05 CET.
  const window = {
    ...estimated,
    earliest: "2026-10-25T00:55:00.000Z",
    latest: "2026-10-25T02:05:00.000Z",
  }
  assert.equal(
    arrivalEstimateText(window, "da"),
    "Forventet ankomst 02:55–03:05",
  )
})

test("EP: an unavailable estimate says so, without a time", () => {
  const unavailable = {
    status: "unavailable",
    earliest: null,
    latest: null,
    basis: "platform_defaults",
  } as const
  assert.equal(
    arrivalEstimateText(unavailable, "da"),
    "Intet ankomstestimat lige nu",
  )
  assert.equal(
    arrivalEstimateText(unavailable, "en"),
    "No arrival estimate available right now",
  )
})

test("EP: no estimate, or a read from before the flag, shows no line", () => {
  assert.equal(arrivalEstimateText(null, "da"), null)
  assert.equal(arrivalEstimateText(undefined, "en"), null)
})
