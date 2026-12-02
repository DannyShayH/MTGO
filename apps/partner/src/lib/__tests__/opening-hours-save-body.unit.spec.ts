import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { openingHoursSaveBody } from "../opening-hours-save-body.ts"

describe("the opening hours a save sends (#297)", () => {
  it("sends only the revision and periods of a week read with its next change", () => {
    const read = {
      revision: 3,
      periods: [{ weekday: 1, opens_at: 600, closes_at: 1320 }],
      next_change: { kind: "closed", at: "2026-12-07T21:00:00.000Z" },
    }

    assert.deepEqual(JSON.parse(openingHoursSaveBody(read)), {
      revision: 3,
      periods: [{ weekday: 1, opens_at: 600, closes_at: 1320 }],
    })
  })
})
