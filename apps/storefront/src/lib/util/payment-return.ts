/** What a payment provider's redirect back to the storefront carries. */
export type PaymentReturn =
  | { kind: "adyen"; cartId: string; redirectResult: string }
  | {
      kind: "stripe"
      cartId: string
      paymentIntent: string
      clientSecret: string
      /** The Customer backed out or the bank declined. */
      hasFailed: boolean
    }
  | { kind: "incomplete" }

export function readPaymentReturn(params: URLSearchParams): PaymentReturn {
  const cartId = params.get("cart_id")
  if (!cartId) return { kind: "incomplete" }

  // Adyen returns the shopper here after a redirect, for example to their bank's
  // authentication page, with the result to submit to the payment session.
  const redirectResult = params.get("redirectResult")
  if (redirectResult) return { kind: "adyen", cartId, redirectResult }

  const paymentIntent = params.get("payment_intent")
  const clientSecret = params.get("payment_intent_client_secret")
  if (!paymentIntent || !clientSecret) return { kind: "incomplete" }
  return {
    kind: "stripe",
    cartId,
    paymentIntent,
    clientSecret,
    hasFailed: params.get("redirect_status") === "failed",
  }
}

/** Whether the cart has the returned intent as a session, with its secret. */
export const hasPaymentSession = (
  sessions: { data?: Record<string, unknown> | null }[] | null | undefined,
  returned: { paymentIntent: string; clientSecret: string },
): boolean =>
  sessions?.find(({ data }) => data?.id === returned.paymentIntent)?.data
    ?.client_secret === returned.clientSecret

/**
 * The payment step, with Stripe's own return parameters so the checkout can
 * tell how the off-site authorization ended.
 */
export function paymentRetryParams(returned: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams({ step: "payment" })
  for (const key of [
    "payment_intent",
    "payment_intent_client_secret",
    "redirect_status",
  ]) {
    const value = returned.get(key)
    if (value) params.set(key, value)
  }
  return params
}

/**
 * The pages a payment return leads to. Without a country code the middleware
 * resolves the Customer's region and prefixes it; either way every redirect
 * stays on this origin.
 */
export function paymentReturnPaths(countryCode: string | null) {
  const prefix = countryCode ? `/${countryCode}` : ""
  return {
    paymentFailed: `${prefix}/cart?error=payment_failed`,
    orderFailed: `${prefix}/cart?error=order_failed`,
    checkout: (params: URLSearchParams) => `${prefix}/checkout?${params}`,
  }
}
