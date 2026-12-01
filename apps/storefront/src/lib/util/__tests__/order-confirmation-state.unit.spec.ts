import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { orderConfirmationState } from "../order-confirmation-state.ts"

const read = (state: string, delivery: { outcome: string | null } | null) =>
  ({ state: "success", progress: { state, delivery } }) as const

describe("the Order page's top card (#285)", () => {
  const rows = [
    {
      reason: "DT: delivered outcome",
      read: read("ready", { outcome: "delivered" }),
      expected: "delivered",
    },
    {
      reason: "DT: awaiting acceptance, no delivery",
      read: read("awaiting_acceptance", null),
      expected: "placed",
    },
    {
      reason: "DT: accepted, no delivery yet",
      read: read("accepted", null),
      expected: "placed",
    },
    {
      reason: "DT: preparing, delivery claimed",
      read: read("preparing", { outcome: null }),
      expected: "placed",
    },
    {
      reason: "DT: ready, delivery on its way",
      read: read("ready", { outcome: null }),
      expected: "placed",
    },
    {
      reason: "DT: cancelled Order without delivery",
      read: read("cancelled", null),
      expected: "cancelled",
    },
    {
      reason: "DT: cancelled delivery outcome",
      read: read("ready", { outcome: "cancelled" }),
      expected: "cancelled",
    },
    {
      reason: "DT: failed delivery outcome",
      read: read("ready", { outcome: "failed" }),
      expected: "cancelled",
    },
    { reason: "EP: no progress read", read: undefined, expected: "placed" },
    {
      reason: "EP: progress read failed",
      read: { state: "failed" } as const,
      expected: "placed",
    },
    {
      reason: "EP: progress refused",
      read: { state: "not_found" } as const,
      expected: "placed",
    },
  ]
  for (const row of rows)
    it(row.reason, () => {
      assert.equal(orderConfirmationState(row.read), row.expected)
    })
})
