import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  initialPaymentMethod,
  isPaidByGiftCard,
  isPaymentReady,
} from "../payment-step.ts"

describe("the payment method chosen when the step opens", () => {
  const card = { id: "pp_stripe_stripe" }
  const manual = { id: "pp_system_default" }
  for (const { reason, session, methods, expected } of [
    {
      reason: "DT: the pending session's method wins",
      session: { provider_id: manual.id },
      methods: [card],
      expected: manual.id,
    },
    {
      reason: "BVA: the only method is chosen",
      session: undefined,
      methods: [manual],
      expected: manual.id,
    },
    {
      reason: "BVA: two methods leave the choice to the Customer",
      session: undefined,
      methods: [card, manual],
      expected: "",
    },
    {
      reason: "BVA: no method leaves nothing chosen",
      session: undefined,
      methods: [],
      expected: "",
    },
  ])
    it(reason, () =>
      assert.equal(initialPaymentMethod(session, methods), expected),
    )
})

describe("whether gift cards pay for the whole basket", () => {
  for (const { reason, cart, expected } of [
    {
      reason: "DT: a gift card and nothing left to pay",
      cart: { gift_cards: [{ id: "gc_1" }], total: 0 },
      expected: true,
    },
    {
      reason: "DT: a gift card with an amount left to pay",
      cart: { gift_cards: [{ id: "gc_1" }], total: 1 },
      expected: false,
    },
    {
      reason: "DT: nothing to pay without a gift card",
      cart: { gift_cards: [], total: 0 },
      expected: false,
    },
    {
      reason: "EP: a cart read without gift cards",
      cart: { total: 0 },
      expected: false,
    },
  ])
    it(reason, () => assert.equal(isPaidByGiftCard(cart), expected))
})

describe("whether payment is ready for review", () => {
  for (const { reason, facts, expected } of [
    {
      reason: "DT: a pending session and a delivery method",
      facts: {
        hasSession: true,
        hasDeliveryMethod: true,
        isGiftCardPayment: false,
      },
      expected: true,
    },
    {
      reason: "DT: a pending session without a delivery method",
      facts: {
        hasSession: true,
        hasDeliveryMethod: false,
        isGiftCardPayment: false,
      },
      expected: false,
    },
    {
      reason: "DT: no session",
      facts: {
        hasSession: false,
        hasDeliveryMethod: true,
        isGiftCardPayment: false,
      },
      expected: false,
    },
    {
      reason: "DT: gift cards need neither",
      facts: {
        hasSession: false,
        hasDeliveryMethod: false,
        isGiftCardPayment: true,
      },
      expected: true,
    },
  ])
    it(reason, () => assert.equal(isPaymentReady(facts), expected))
})
