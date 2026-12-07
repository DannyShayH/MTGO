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
  assert.deepEqual(arrivalEstimateText(estimated, "da"), {
    label: "Forventet ankomst",
    window: "18:35–18:50",
  })
  assert.deepEqual(arrivalEstimateText(estimated, "en"), {
    label: "Estimated arrival",
    window: "18:35–18:50",
  })
})

test("BVA: a window across the night clocks go back reads forwards on the Copenhagen clock", () => {
  // 25 October 2026: 00:55 UTC is 02:55 CEST, 02:05 UTC is 03:05 CET.
  const window = {
    ...estimated,
    earliest: "2026-10-25T00:55:00.000Z",
    latest: "2026-10-25T02:05:00.000Z",
  }
  assert.deepEqual(arrivalEstimateText(window, "da"), {
    label: "Forventet ankomst",
    window: "02:55–03:05",
  })
})

test("EP: an unavailable estimate says so, without a time", () => {
  const unavailable = {
    status: "unavailable",
    earliest: null,
    latest: null,
    basis: "platform_defaults",
  } as const
  assert.deepEqual(arrivalEstimateText(unavailable, "da"), {
    label: "Intet ankomstestimat lige nu",
    window: null,
  })
  assert.deepEqual(arrivalEstimateText(unavailable, "en"), {
    label: "No arrival estimate available right now",
    window: null,
  })
})

test("EP: no estimate, or a read from before the flag, shows no line", () => {
  assert.equal(arrivalEstimateText(null, "da"), null)
  assert.equal(arrivalEstimateText(undefined, "en"), null)
})

test("shows the late line without a time in both languages", () => {
  const late = { ...estimated, status: "late" as const }
  assert.deepEqual(arrivalEstimateText(late, "da"), {
    label: "Det tager længere end forventet",
    window: null,
  })
  assert.deepEqual(arrivalEstimateText(late, "en"), {
    label: "Taking longer than estimated",
    window: null,
  })
})
