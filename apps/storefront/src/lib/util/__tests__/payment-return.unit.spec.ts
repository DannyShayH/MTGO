import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  hasPaymentSession,
  paymentReturnPaths,
  paymentRetryParams,
  readPaymentReturn,
  type PaymentReturn,
} from "../payment-return.ts"

const stripeReturn = {
  cart_id: "cart_1",
  payment_intent: "pi_1",
  payment_intent_client_secret: "pi_1_secret",
}

describe("which payment provider sent the Customer back", () => {
  const cases: {
    reason: string
    query: Record<string, string>
    expected: PaymentReturn
  }[] = [
    {
      reason: "DT: a cart with Adyen's result is an Adyen return",
      query: { cart_id: "cart_1", redirectResult: "result" },
      expected: { kind: "adyen", cartId: "cart_1", redirectResult: "result" },
    },
    {
      reason: "DT: Adyen's result wins over Stripe's parameters",
      query: { ...stripeReturn, redirectResult: "result" },
      expected: { kind: "adyen", cartId: "cart_1", redirectResult: "result" },
    },
    {
      reason: "DT: a cart with Stripe's intent and secret is a Stripe return",
      query: { ...stripeReturn, redirect_status: "succeeded" },
      expected: {
        kind: "stripe",
        cartId: "cart_1",
        paymentIntent: "pi_1",
        clientSecret: "pi_1_secret",
        hasFailed: false,
      },
    },
    {
      reason: "DT: Stripe's failed status is a declined or abandoned payment",
      query: { ...stripeReturn, redirect_status: "failed" },
      expected: {
        kind: "stripe",
        cartId: "cart_1",
        paymentIntent: "pi_1",
        clientSecret: "pi_1_secret",
        hasFailed: true,
      },
    },
    {
      reason: "DT: no cart, even with Adyen's result",
      query: { redirectResult: "result" },
      expected: { kind: "incomplete" },
    },
    {
      reason: "DT: a cart without Stripe's intent",
      query: { cart_id: "cart_1", payment_intent_client_secret: "secret" },
      expected: { kind: "incomplete" },
    },
    {
      reason: "DT: a cart without Stripe's secret",
      query: { cart_id: "cart_1", payment_intent: "pi_1" },
      expected: { kind: "incomplete" },
    },
    {
      reason: "BVA: empty parameters count as missing",
      query: { ...stripeReturn, cart_id: "" },
      expected: { kind: "incomplete" },
    },
  ]
  for (const { reason, query, expected } of cases)
    it(reason, () =>
      assert.deepEqual(readPaymentReturn(new URLSearchParams(query)), expected),
    )
})

describe("whether the returned intent belongs to the cart", () => {
  const returned = { paymentIntent: "pi_1", clientSecret: "pi_1_secret" }
  const session = { data: { id: "pi_1", client_secret: "pi_1_secret" } }
  const other = { data: { id: "pi_2", client_secret: "pi_2_secret" } }
  const cases = [
    {
      reason: "EP: the cart's only session",
      sessions: [session],
      isExpected: true,
    },
    {
      reason: "EP: one of several",
      sessions: [other, session],
      isExpected: true,
    },
    { reason: "EP: another intent", sessions: [other], isExpected: false },
    {
      reason: "EP: the right intent with another secret",
      sessions: [{ data: { id: "pi_1", client_secret: "forged" } }],
      isExpected: false,
    },
    { reason: "EP: a session without data", sessions: [{}], isExpected: false },
    { reason: "BVA: no sessions", sessions: [], isExpected: false },
    {
      reason: "EP: the cart could not be read",
      sessions: undefined,
      isExpected: false,
    },
  ]
  for (const { reason, sessions, isExpected } of cases)
    it(reason, () =>
      assert.equal(hasPaymentSession(sessions, returned), isExpected),
    )
})

describe("what a retried Stripe payment hands to the checkout", () => {
  it("EP: the payment step with Stripe's own parameters and nothing else", () =>
    assert.equal(
      paymentRetryParams(
        new URLSearchParams({
          ...stripeReturn,
          redirect_status: "failed",
          country_code: "dk",
        }),
      ).toString(),
      "step=payment&payment_intent=pi_1&payment_intent_client_secret=pi_1_secret&redirect_status=failed",
    ))
  it("EP: a missing parameter is left out", () =>
    assert.equal(
      paymentRetryParams(
        new URLSearchParams({ payment_intent: "pi_1" }),
      ).toString(),
      "step=payment&payment_intent=pi_1",
    ))
})

describe("where the Customer goes after a payment return", () => {
  it("EP: with a country code every path starts with it", () => {
    const paths = paymentReturnPaths("dk")
    assert.equal(paths.paymentFailed, "/dk/cart?error=payment_failed")
    assert.equal(paths.orderFailed, "/dk/cart?error=order_failed")
    assert.equal(
      paths.checkout(new URLSearchParams({ step: "address" })),
      "/dk/checkout?step=address",
    )
  })
  it("EP: without one the middleware adds the Customer's region", () => {
    const paths = paymentReturnPaths(null)
    assert.equal(paths.paymentFailed, "/cart?error=payment_failed")
    assert.equal(paths.orderFailed, "/cart?error=order_failed")
    assert.equal(
      paths.checkout(new URLSearchParams({ step: "payment" })),
      "/checkout?step=payment",
    )
  })
})
