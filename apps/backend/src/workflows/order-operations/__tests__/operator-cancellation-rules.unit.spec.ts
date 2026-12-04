import {
  canCancelWithPartialRefund,
  decideOperatorCancellation,
  decideOperatorCancellationWithOwedRefund,
  partialRefund,
} from "../operator-cancellation-rules"

const acceptedAt = new Date("2026-11-24T12:00:00.000Z")
const cancel = { outcome: "cancel", category: "operator_cancelled" }
const unended = { terminal_outcome: null }

/**
 * Decision table (coding standard §8.2). Delivered means the Order or its
 * delivery recorded the handover; accepted means accepted and still active.
 *
 * | Rule | Cancelled? | Delivered? | Accepted? | Result                       |
 * | ---- | ---------- | ---------- | --------- | ---------------------------- |
 * | R1   | Yes        | -          | -         | already_cancelled            |
 * | R2   | No         | Yes        | -         | refused (order_delivered)    |
 * | R3   | No         | No         | No        | refused (order_not_accepted) |
 * | R4   | No         | No         | Yes       | cancel (operator_cancelled)  |
 *
 * R4 also takes one representative of each accepted stage (EP).
 */
describe("The Operator cancellation decision (#199)", () => {
  it.each([
    {
      order: { state: "accepted", accepted_at: acceptedAt },
      delivery: unended,
      expected: cancel,
      reason: "DT R4, EP: accepted work, unassigned or assigned",
    },
    {
      order: { state: "preparing", accepted_at: acceptedAt },
      delivery: unended,
      expected: cancel,
      reason: "DT R4, EP: food in preparation",
    },
    {
      order: { state: "ready", accepted_at: acceptedAt },
      delivery: unended,
      expected: cancel,
      reason: "DT R4, EP: food ready, also when the agent already picked it up",
    },
    {
      order: { state: "ready", accepted_at: acceptedAt },
      delivery: null,
      expected: cancel,
      reason: "DT R4: an accepted Order whose delivery is not readable",
    },
    {
      order: { state: "awaiting_acceptance", accepted_at: null },
      delivery: null,
      expected: { outcome: "refused", code: "order_not_accepted" },
      reason: "DT R3: before acceptance the Customer and Restaurant decide",
    },
    {
      order: {
        state: "ready",
        accepted_at: acceptedAt,
        delivery_outcome: "delivered",
      },
      delivery: { terminal_outcome: "delivered" },
      expected: { outcome: "refused", code: "order_delivered" },
      reason: "DT R2: the Order recorded the handover",
    },
    {
      order: {
        state: "ready",
        accepted_at: acceptedAt,
        delivery_outcome: null,
      },
      delivery: { terminal_outcome: "delivered" },
      expected: { outcome: "refused", code: "order_delivered" },
      reason:
        "DT R2: the handover committed but the Order has not copied it (#204)",
    },
    {
      order: { state: "cancelled", accepted_at: acceptedAt },
      delivery: { terminal_outcome: "cancelled" },
      expected: { outcome: "already_cancelled" },
      reason:
        "DT R1: a recorded cancellation is the current outcome for a repeat",
    },
  ] as const)(
    "decides $expected.outcome ($reason)",
    ({ order, delivery, expected }) => {
      expect(decideOperatorCancellation(order, delivery)).toEqual(expected)
    },
  )
})

/**
 * Decision table for Cancel with partial refund (#293; ADR-0025): the same
 * rules as R1-R4, and the Customer bears part of the loss only for prepared
 * food.
 *
 * | Rule | Cancelled? | Delivered? | Accepted? | Preparation started? | Result                            |
 * | ---- | ---------- | ---------- | --------- | -------------------- | --------------------------------- |
 * | P1   | Yes        | -          | -         | -                    | already_cancelled                 |
 * | P2   | No         | Yes        | -         | -                    | refused (order_delivered)         |
 * | P3   | No         | No         | No        | -                    | refused (order_not_accepted)      |
 * | P4   | No         | No         | Yes       | No                   | refused (preparation_not_started) |
 * | P5   | No         | No         | Yes       | Yes                  | cancel (operator_cancelled)       |
 */
describe("The Cancel with partial refund decision (#293)", () => {
  const startedAt = new Date("2026-11-24T12:05:00.000Z")
  it.each([
    {
      order: {
        state: "cancelled",
        accepted_at: acceptedAt,
        preparation_started_at: null,
      },
      delivery: null,
      expected: { outcome: "already_cancelled" },
      reason: "DT P1: a repeat returns the recorded cancellation",
    },
    {
      order: {
        state: "ready",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
        delivery_outcome: "delivered",
      },
      delivery: { terminal_outcome: "delivered" },
      expected: { outcome: "refused", code: "order_delivered" },
      reason: "DT P2: delivered food is never cancelled",
    },
    {
      order: {
        state: "awaiting_acceptance",
        accepted_at: null,
        preparation_started_at: null,
      },
      delivery: null,
      expected: { outcome: "refused", code: "order_not_accepted" },
      reason: "DT P3: before acceptance",
    },
    {
      order: {
        state: "accepted",
        accepted_at: acceptedAt,
        preparation_started_at: null,
      },
      delivery: unended,
      expected: { outcome: "refused", code: "preparation_not_started" },
      reason: "DT P4: no prepared food, so no loss for the Customer to share",
    },
    {
      order: {
        state: "preparing",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
      },
      delivery: unended,
      expected: cancel,
      reason: "DT P5: food in preparation",
    },
    {
      order: {
        state: "ready",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
      },
      delivery: { terminal_outcome: null },
      expected: cancel,
      reason: "DT P5: food ready or picked up",
    },
  ] as const)(
    "decides $expected.outcome ($reason)",
    ({ order, delivery, expected }) => {
      expect(decideOperatorCancellation(order, delivery, 50)).toEqual(expected)
    },
  )

  it("still allows a Full refund before preparation (R4 unchanged)", () => {
    expect(
      decideOperatorCancellation(
        {
          state: "accepted",
          accepted_at: acceptedAt,
          preparation_started_at: null,
        },
        unended,
      ),
    ).toEqual(cancel)
  })

  // The Open Orders hint asks the same rule without choosing a share (#314).
  it.each([
    {
      order: {
        state: "preparing",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
      },
      expected: true,
      reason: "DT P5: food in preparation",
    },
    {
      order: {
        state: "accepted",
        accepted_at: acceptedAt,
        preparation_started_at: null,
      },
      expected: false,
      reason: "DT P4: preparation not started",
    },
    {
      order: {
        state: "cancelled",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
      },
      expected: false,
      reason: "DT P1: already cancelled",
    },
    {
      order: {
        state: "ready",
        accepted_at: acceptedAt,
        preparation_started_at: startedAt,
        delivery_outcome: "delivered",
      },
      expected: false,
      reason: "DT P2: delivered",
    },
    {
      order: {
        state: "awaiting_acceptance",
        accepted_at: null,
        preparation_started_at: null,
      },
      expected: false,
      reason: "DT P3: before acceptance",
    },
  ] as const)(
    "offers a partial refund: $expected ($reason)",
    ({ order, expected }) => {
      expect(canCancelWithPartialRefund(order)).toBe(expected)
    },
  )
})

/**
 * Decision table for the rule with the refund still owed, shared by the
 * cancellation and its preview (#311). It adds one rule to P1-P5: a Partial
 * refund of nothing is refused.
 *
 * | Rule | Base decision | Percentage? | Owed? | Result                       |
 * | ---- | ------------- | ----------- | ----- | ---------------------------- |
 * | O1   | cancel        | Yes         | No    | refused (nothing_to_refund)  |
 * | O2   | cancel        | Yes         | Yes   | cancel                       |
 * | O3   | cancel        | No          | No    | cancel (Full refund of none) |
 * | O4   | refused       | Yes         | No    | the base refusal             |
 * | O5   | cancelled     | Yes         | No    | already_cancelled            |
 */
describe("The Operator cancellation decision with the refund owed (#311)", () => {
  const prepared = {
    state: "preparing",
    accepted_at: acceptedAt,
    preparation_started_at: new Date("2026-11-24T12:05:00.000Z"),
  } as const
  const owed = {
    payment_id: "pay_1",
    amount: "95",
    paid_amount: "95",
    currency_code: "dkk",
  }
  it.each([
    {
      order: prepared,
      owed: null,
      percentage: 50,
      expected: { outcome: "refused", code: "nothing_to_refund" },
      reason: "DT O1: a share of nothing would drop the chosen share",
    },
    {
      order: prepared,
      owed,
      percentage: 50,
      expected: cancel,
      reason: "DT O2: something captured is left to share",
    },
    {
      order: prepared,
      owed: null,
      percentage: null,
      expected: cancel,
      reason: "DT O3: a Full refund does not read what is owed",
    },
    {
      order: { ...prepared, preparation_started_at: null },
      owed: null,
      percentage: 50,
      expected: { outcome: "refused", code: "preparation_not_started" },
      reason: "DT O4: the Order's refusal comes first",
    },
    {
      order: { ...prepared, state: "cancelled" },
      owed: null,
      percentage: 50,
      expected: { outcome: "already_cancelled" },
      reason: "DT O5: a repeat is no refusal",
    },
  ] as const)(
    "decides $expected.outcome ($reason)",
    ({ order, owed, percentage, expected }) => {
      expect(
        decideOperatorCancellationWithOwedRefund(
          order,
          unended,
          owed,
          percentage,
        ),
      ).toEqual(expected)
    },
  )
})

describe("The partial refund amount (#293; ADR-0025)", () => {
  const owed = (amount: string, paid_amount: string) => ({
    payment_id: "pay_1",
    amount,
    paid_amount,
    currency_code: "dkk",
  })

  it.each([
    {
      amount: "199.95",
      paid: "199.95",
      percentage: 50,
      refund: "99.98",
      retained: "99.97",
      reason: "Worked example from the grill: half a øre rounds away from zero",
    },
    {
      amount: "199.95",
      paid: "199.95",
      percentage: 25,
      refund: "49.99",
      retained: "149.96",
      reason: "EP: 25% of an odd amount rounds up at the third decimal",
    },
    {
      amount: "199.95",
      paid: "199.95",
      percentage: 75,
      refund: "149.96",
      retained: "49.99",
      reason: "EP: 75% leaves the complement of the 25% refund",
    },
    {
      amount: "100",
      paid: "100",
      percentage: 75,
      refund: "75",
      retained: "25",
      reason: "EP: a whole amount needs no rounding",
    },
    {
      amount: "0.02",
      paid: "0.02",
      percentage: 25,
      refund: "0.01",
      retained: "0.01",
      reason: "BVA: the smallest amount that splits into two øre",
    },
    {
      amount: "0.01",
      paid: "0.01",
      percentage: 50,
      refund: "0.01",
      retained: "0",
      reason: "BVA: one øre rounds up, so nothing is retained",
    },
    {
      // DKK 200.00 captured, DKK 50.00 refunded by hand: 150.00 is left.
      amount: "150",
      paid: "200",
      percentage: 50,
      refund: "75",
      retained: "75",
      reason:
        "EP: after an earlier refund outside MTOGO the full capture stays paid (#312)",
    },
  ] as const)(
    "refunds $refund and retains $retained of $amount at $percentage% ($reason)",
    ({ amount, paid, percentage, refund, retained }) => {
      expect(partialRefund(owed(amount, paid), percentage)).toEqual({
        payment_id: "pay_1",
        currency_code: "dkk",
        amount: refund,
        retained_amount: retained,
        refund_percentage: percentage,
        paid_amount: paid,
      })
    },
  )
})
