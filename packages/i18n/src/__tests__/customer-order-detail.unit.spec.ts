import { test } from "node:test"
import assert from "node:assert/strict"
import {
  CUSTOMER_ORDER_DETAIL_TEXT,
  FOOD_STEPS,
  foodProgressSteps,
  type FoodProgressFacts,
} from "../customer-order-detail.ts"
import { formatText } from "../format.ts"

const placed = "2026-11-19T11:00:00.000Z"
const accepted = "2026-11-19T11:02:00.000Z"
const started = "2026-11-19T11:04:00.000Z"
const ready = "2026-11-19T11:20:00.000Z"
const cancelledAt = "2026-11-19T11:05:00.000Z"

const awaiting: FoodProgressFacts = {
  state: "awaiting_acceptance",
  placed_at: placed,
  accepted_at: null,
  preparation_started_at: null,
  ready_at: null,
  cancellation: null,
}

/** One row per rule case: the reason, the recorded facts, the steps shown. */
const rows: {
  reason: string
  facts: FoodProgressFacts
  steps: [key: string, status: string, at: string | null][]
}[] = [
  {
    reason:
      "EP: an awaiting Order is placed, with every later step upcoming and untimed",
    facts: awaiting,
    steps: [
      ["placed", "current", placed],
      ["accepted", "upcoming", null],
      ["preparing", "upcoming", null],
      ["ready", "upcoming", null],
    ],
  },
  {
    reason:
      "EP: while preparing, earlier steps are done at their recorded times and readiness is upcoming",
    facts: {
      ...awaiting,
      state: "preparing",
      accepted_at: accepted,
      preparation_started_at: started,
    },
    steps: [
      ["placed", "completed", placed],
      ["accepted", "completed", accepted],
      ["preparing", "current", started],
      ["ready", "upcoming", null],
    ],
  },
  {
    reason:
      "BVA: ready food is the last food step and claims nothing beyond it",
    facts: {
      ...awaiting,
      state: "ready",
      accepted_at: accepted,
      preparation_started_at: started,
      ready_at: ready,
    },
    steps: [
      ["placed", "completed", placed],
      ["accepted", "completed", accepted],
      ["preparing", "completed", started],
      ["ready", "current", ready],
    ],
  },
  {
    reason:
      "EP: a cancelled Order keeps its real milestones and ends, done, in the cancellation instead of a completed food path",
    facts: {
      ...awaiting,
      state: "cancelled",
      cancellation: { effective_at: cancelledAt },
    },
    steps: [
      ["placed", "completed", placed],
      ["cancelled", "completed", cancelledAt],
    ],
  },
  {
    reason:
      "EP: a cancellation after acceptance preserves the acceptance it really had",
    facts: {
      ...awaiting,
      state: "cancelled",
      accepted_at: accepted,
      cancellation: { effective_at: cancelledAt },
    },
    steps: [
      ["placed", "completed", placed],
      ["accepted", "completed", accepted],
      ["cancelled", "completed", cancelledAt],
    ],
  },
]

for (const { reason, facts, steps } of rows)
  test(reason, () => {
    assert.deepEqual(
      foodProgressSteps(facts),
      steps.map(([key, status, at]) => ({ key, status, at })),
    )
  })

const STATES = [
  "awaiting_acceptance",
  "accepted",
  "preparing",
  "ready",
  "cancelled",
] as const

test("every step, step status and Order state has a Danish and an English text", () => {
  for (const locale of ["da", "en"] as const) {
    const text = CUSTOMER_ORDER_DETAIL_TEXT[locale]
    for (const key of [...FOOD_STEPS, "cancelled"] as const)
      assert.ok(text[`step_${key}`].trim(), `${locale}.step_${key}`)
    for (const status of ["completed", "current", "upcoming"] as const)
      assert.ok(text[`step_${status}`].trim(), `${locale}.step_${status}`)
    for (const state of STATES) {
      assert.ok(text[`now_${state}`].trim(), `${locale}.now_${state}`)
      assert.ok(text[`state_${state}`].trim(), `${locale}.state_${state}`)
    }
  }
})

test("delivery milestones preserve kitchen progress and end with the recorded failure", () => {
  const steps = foodProgressSteps({
    ...awaiting,
    state: "preparing",
    accepted_at: accepted,
    preparation_started_at: started,
    delivery: {
      assigned_at: "2026-11-19T11:03:00.000Z",
      picked_up_at: null,
      delivered_at: null,
      ended_at: "2026-11-19T11:10:00.000Z",
      outcome: "failed",
    },
  })
  assert.deepEqual(
    steps.map(({ key, status, at }) => [key, status, at]),
    [
      ["placed", "completed", placed],
      ["accepted", "completed", accepted],
      ["preparing", "completed", started],
      ["assigned", "completed", "2026-11-19T11:03:00.000Z"],
      ["failed", "completed", "2026-11-19T11:10:00.000Z"],
    ],
  )
})

test("assignment and preparation can both be current", () => {
  const steps = foodProgressSteps({
    ...awaiting,
    state: "preparing",
    accepted_at: accepted,
    preparation_started_at: started,
    delivery: {
      assigned_at: null,
      picked_up_at: null,
      delivered_at: null,
      ended_at: null,
      outcome: null,
    },
  })
  assert.ok(
    steps.some((step) => step.key === "preparing" && step.status === "current"),
  )
  assert.ok(
    steps.some(
      (step) => step.key === "finding_agent" && step.status === "current",
    ),
  )
})

test("handover preserves recorded delivery times", () => {
  const steps = foodProgressSteps({
    ...awaiting,
    state: "ready",
    accepted_at: accepted,
    preparation_started_at: started,
    ready_at: ready,
    delivery: {
      assigned_at: accepted,
      picked_up_at: ready,
      delivered_at: cancelledAt,
      ended_at: cancelledAt,
      outcome: "delivered",
    },
  })
  assert.deepEqual(
    steps.slice(-3).map(({ key, status, at }) => [key, status, at]),
    [
      ["assigned", "completed", accepted],
      ["picked_up", "completed", ready],
      ["delivered", "completed", cancelledAt],
    ],
  )
})

test("a picked-up Order has no current food step left", () => {
  const steps = foodProgressSteps({
    ...awaiting,
    state: "ready",
    accepted_at: accepted,
    preparation_started_at: started,
    ready_at: ready,
    delivery: {
      assigned_at: accepted,
      picked_up_at: cancelledAt,
      delivered_at: null,
      ended_at: null,
      outcome: null,
    },
  })
  assert.deepEqual(
    steps.map(({ key, status, at }) => [key, status, at]),
    [
      ["placed", "completed", placed],
      ["accepted", "completed", accepted],
      ["preparing", "completed", started],
      ["ready", "completed", ready],
      ["assigned", "completed", accepted],
      ["picked_up", "completed", cancelledAt],
      ["delivered", "upcoming", null],
    ],
  )
})

test("a pickup recorded before readiness leaves readiness upcoming", () => {
  const steps = foodProgressSteps({
    ...awaiting,
    state: "preparing",
    accepted_at: accepted,
    preparation_started_at: started,
    delivery: {
      assigned_at: accepted,
      picked_up_at: ready,
      delivered_at: null,
      ended_at: null,
      outcome: null,
    },
  })
  assert.deepEqual(
    steps.slice(2, 4).map(({ key, status, at }) => [key, status, at]),
    [
      ["preparing", "completed", started],
      ["ready", "upcoming", null],
    ],
  )
})

test("delivery outcome decisions retain only recorded milestones", () => {
  const cases = [
    {
      reason: "pickup without a terminal outcome remains in progress",
      delivery: {
        assigned_at: accepted,
        picked_up_at: ready,
        delivered_at: null,
        ended_at: null,
        outcome: null,
      },
      last: ["delivered", "upcoming", null],
    },
    {
      reason: "a cancelled delivery ends at its recorded time",
      delivery: {
        assigned_at: accepted,
        picked_up_at: null,
        delivered_at: null,
        ended_at: cancelledAt,
        outcome: "cancelled" as const,
      },
      last: ["cancelled", "completed", cancelledAt],
    },
  ]
  for (const { reason, delivery, last } of cases) {
    const steps = foodProgressSteps({
      ...awaiting,
      state: "ready",
      accepted_at: accepted,
      preparation_started_at: started,
      ready_at: ready,
      delivery,
    })
    const step = steps.at(-1)
    assert.deepEqual(step && [step.key, step.status, step.at], last, reason)
  }
})

test("a rendered Partial refund never doubles the full stop a Danish amount ends with (#313)", () => {
  for (const [locale, tag] of [
    ["da", "da-DK"],
    ["en", "en-GB"],
  ] as const) {
    const money = (amount: number) =>
      new Intl.NumberFormat(tag, { style: "currency", currency: "DKK" }).format(
        amount,
      )
    for (const status of ["pending", "failed", "succeeded"] as const) {
      const sentence = formatText(
        CUSTOMER_ORDER_DETAIL_TEXT[locale][`refund_${status}_partial`],
        { amount: money(47.5), paid: money(95) },
      )
      assert.doesNotMatch(sentence, /\.\./, `${locale} ${status}: ${sentence}`)
    }
  }
})

test("a Partial refund reads 'Refunded X of Y' in each state and never promises the full amount (#293, #313)", () => {
  const expected = {
    da: {
      pending: "Refunderer {amount} af {paid} – det kan tage et øjeblik.",
      failed:
        "Refusion af {amount} af {paid} er ikke gået igennem endnu. Du får stadig pengene tilbage, og MTOGO følger op.",
      // No closing full stop: a Danish amount already ends in "kr.".
      succeeded: "Refunderet {amount} af {paid}",
    },
    en: {
      pending: "Refunding {amount} of {paid}. This may take a moment.",
      failed:
        "Refund of {amount} of {paid} has not gone through yet. You will still get it, and MTOGO will follow up.",
      succeeded: "Refunded {amount} of {paid}.",
    },
  } as const
  for (const locale of ["da", "en"] as const) {
    const text = CUSTOMER_ORDER_DETAIL_TEXT[locale]
    for (const status of ["pending", "failed", "succeeded"] as const) {
      assert.equal(
        text[`refund_${status}_partial`],
        expected[locale][status],
        `${locale} ${status}`,
      )
    }
    assert.doesNotMatch(
      text.cancelled_operator_cancelled_partial,
      /hele beløbet|full amount/,
    )
  }
})
