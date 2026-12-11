import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { OrderProgress } from "@lib/data/orders"
import type { FoodStep } from "@dtc/i18n"
import {
  canRefreshManually,
  feedbackClosesIn,
  progressFreshness,
  shownOrderState,
  splitAssignment,
  type ShownOrderState,
} from "../shown-progress.ts"

type Delivery = NonNullable<OrderProgress["delivery"]>

const delivery = (facts: Partial<Delivery>): Delivery => ({
  assigned_at: "2026-12-11T12:00:00.000Z",
  picked_up_at: null,
  delivered_at: null,
  ended_at: null,
  outcome: null,
  location: {
    state: "not_started",
    latitude: null,
    longitude: null,
    accuracy_m: null,
    observed_at: null,
    received_at: null,
    stale_at: null,
    revision: null,
  },
  ...facts,
})

describe("the Order state the Customer sees", () => {
  const pickedUp = "2026-12-11T12:20:00.000Z"
  const cases: {
    reason: string
    state: OrderProgress["state"]
    delivery: Delivery | null
    expected: ShownOrderState
  }[] = [
    {
      reason: "DT: no delivery shows the food state",
      state: "preparing",
      delivery: null,
      expected: "preparing",
    },
    {
      reason: "DT: an assigned delivery still shows the food state",
      state: "ready",
      delivery: delivery({}),
      expected: "ready",
    },
    {
      reason: "DT: collected food is picked up",
      state: "ready",
      delivery: delivery({ picked_up_at: pickedUp }),
      expected: "picked_up",
    },
    {
      reason: "DT: a handover wins over the pickup",
      state: "ready",
      delivery: delivery({ picked_up_at: pickedUp, outcome: "delivered" }),
      expected: "delivered",
    },
    {
      reason: "DT: a failed delivery wins over the pickup",
      state: "ready",
      delivery: delivery({ picked_up_at: pickedUp, outcome: "failed" }),
      expected: "failed",
    },
    {
      reason: "DT: a cancelled delivery cancels the Order",
      state: "ready",
      delivery: delivery({ picked_up_at: pickedUp, outcome: "cancelled" }),
      expected: "cancelled",
    },
    {
      reason: "DT: a cancelled Order wins over any delivery outcome",
      state: "cancelled",
      delivery: delivery({ outcome: "failed" }),
      expected: "cancelled",
    },
  ]
  for (const { reason, expected, ...progress } of cases)
    it(reason, () => assert.equal(shownOrderState(progress), expected))
})

describe("how current the shown progress is", () => {
  for (const { reason, isRefused, failures, expected } of [
    {
      reason: "BVA: no failed read is current",
      isRefused: false,
      failures: 0,
      expected: "current",
    },
    {
      reason: "BVA: one failed read is stale",
      isRefused: false,
      failures: 1,
      expected: "stale",
    },
    {
      reason: "DT: a refusal wins over failed reads",
      isRefused: true,
      failures: 1,
      expected: "refused",
    },
    {
      reason: "DT: a refusal without failed reads is refused",
      isRefused: true,
      failures: 0,
      expected: "refused",
    },
  ])
    it(reason, () =>
      assert.equal(progressFreshness(isRefused, failures), expected),
    )
})

describe("when the Customer may refresh by hand", () => {
  const live = {
    connection: "live",
    freshness: "current",
    hasProgress: true,
  } as const
  for (const { reason, page, expected } of [
    {
      reason: "DT: not while the page updates live",
      page: live,
      expected: false,
    },
    {
      reason: "DT: while the page checks instead",
      page: { ...live, connection: "checking" as const },
      expected: true,
    },
    {
      reason: "DT: once tracking has ended",
      page: { ...live, connection: null },
      expected: true,
    },
    {
      reason: "DT: after a failed read",
      page: { ...live, freshness: "stale" as const },
      expected: true,
    },
    {
      reason: "DT: while there is no progress to show",
      page: { ...live, hasProgress: false },
      expected: true,
    },
  ])
    it(reason, () => assert.equal(canRefreshManually(page), expected))
})

describe("the Delivery agent's assignment beside the timeline", () => {
  const placed: FoodStep = { key: "placed", status: "completed", at: null }
  const pickedUp: FoodStep = { key: "picked_up", status: "upcoming", at: null }
  for (const key of ["assigned", "finding_agent"] as const)
    it(`EP: takes ${key} out of the timeline`, () => {
      const assignment: FoodStep = { key, status: "current", at: null }
      assert.deepEqual(splitAssignment([placed, assignment, pickedUp]), {
        assignment,
        timeline: [placed, pickedUp],
      })
    })

  it("EP: leaves a timeline without an assignment whole", () => {
    assert.deepEqual(splitAssignment([placed]), {
      assignment: undefined,
      timeline: [placed],
    })
  })
})

describe("the time until feedback closes", () => {
  const serverTime = "2026-12-11T12:00:00.000Z"
  const eligibility = (closes_at: string | null, can_submit = true) => ({
    status: "available" as const,
    closes_at,
    can_submit,
  })
  for (const { reason, feedback, expected } of [
    {
      reason: "BVA: one millisecond left",
      feedback: eligibility("2026-12-11T12:00:00.001Z"),
      expected: 1,
    },
    {
      reason: "BVA: closing exactly at the read",
      feedback: eligibility("2026-12-11T12:00:00.000Z"),
      expected: null,
    },
    {
      reason: "EP: already closed",
      feedback: eligibility("2026-12-11T11:00:00.000Z"),
      expected: null,
    },
    {
      reason: "EP: feedback cannot be submitted",
      feedback: eligibility("2026-12-11T13:00:00.000Z", false),
      expected: null,
    },
    {
      reason: "EP: no closing time",
      feedback: eligibility(null),
      expected: null,
    },
    {
      reason: "EP: an unreadable closing time",
      feedback: eligibility("soon"),
      expected: null,
    },
    {
      reason: "EP: the read says nothing about feedback",
      feedback: undefined,
      expected: null,
    },
  ])
    it(reason, () =>
      assert.equal(feedbackClosesIn(feedback, serverTime), expected),
    )
})
