import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { requestedDeliveryChoice } from "../requested-delivery.ts"

const offered = [
  { at: "2026-12-01T17:15:00.000Z", label: "18:15" },
  { at: "2026-12-01T17:30:00.000Z", label: "18:30" },
]

describe("the requested delivery time the checkout offers again", () => {
  it("EP: an as soon as possible checkout keeps as soon as possible", () => {
    assert.deepEqual(requestedDeliveryChoice(null, offered), {
      selected: "",
      stale: null,
    })
  })

  it("EP: a reviewed time that is still offered stays selected", () => {
    assert.deepEqual(
      requestedDeliveryChoice("2026-12-01T17:30:00.000Z", offered),
      { selected: "2026-12-01T17:30:00.000Z", stale: null },
    )
  })

  it("EP: a reviewed time no longer offered is named and falls back to as soon as possible", () => {
    assert.deepEqual(
      requestedDeliveryChoice("2026-12-01T17:00:00.000Z", offered),
      { selected: "", stale: "2026-12-01T17:00:00.000Z" },
    )
  })

  it("EP: with no time offered at all, the reviewed time is stale", () => {
    assert.deepEqual(requestedDeliveryChoice("2026-12-01T17:30:00.000Z", []), {
      selected: "",
      stale: "2026-12-01T17:30:00.000Z",
    })
  })
})
