import { sdk } from "@lib/config"
import { submitAdyenPayment } from "@lib/data/adyen"
import { placeOrder } from "@lib/data/cart"
import type { CartRefusal } from "@lib/data/cart-refusal"
import { getAuthHeaders, setCartId } from "@lib/data/cookies"
import { recoveryStepOf } from "@lib/util/checkout-step"
import {
  hasPaymentSession,
  paymentRetryParams,
  paymentReturnPaths,
  readPaymentReturn,
  type PaymentReturn,
} from "@lib/util/payment-return"
import { HttpTypes } from "@medusajs/types"
import { unstable_rethrow } from "next/navigation"
import { NextRequest, NextResponse } from "next/server"

type ReturnPaths = ReturnType<typeof paymentReturnPaths>
type ReturnOf<Kind extends PaymentReturn["kind"]> = Extract<
  PaymentReturn,
  { kind: Kind }
>

export async function GET(req: NextRequest) {
  const { origin, searchParams } = req.nextUrl
  const paths = paymentReturnPaths(searchParams.get("country_code"))
  const paymentReturn = readPaymentReturn(searchParams)

  let path = paths.paymentFailed
  if (paymentReturn.kind === "adyen")
    path = await settleAdyenReturn(paymentReturn, paths)
  if (paymentReturn.kind === "stripe")
    path = await settleStripeReturn(paymentReturn, paths, searchParams)

  return NextResponse.redirect(`${origin}${path}`)
}

/**
 * The checkout step a refusal sends the Customer back to, if any. A refused
 * requested delivery time is chosen anew in the delivery details, which name
 * the refused time (#301).
 */
function recoveryPathOf(refusal: CartRefusal | undefined, paths: ReturnPaths) {
  const step = refusal && recoveryStepOf(refusal.error.code)
  return step ? paths.checkout(new URLSearchParams({ step })) : undefined
}

/** Where to go after Adyen's result was submitted without a placed Order. */
async function settleAdyenReturn(
  { cartId, redirectResult }: ReturnOf<"adyen">,
  paths: ReturnPaths,
): Promise<string> {
  await setCartId(cartId)

  let result: Awaited<ReturnType<typeof submitAdyenPayment>> | undefined
  try {
    // Redirects to the order confirmation once the payment is authorized.
    result = await submitAdyenPayment({ details: { redirectResult } }, cartId)
  } catch (error) {
    unstable_rethrow(error)
  }

  const refusal = result && "refusal" in result ? result.refusal : undefined
  return recoveryPathOf(refusal, paths) ?? paths.paymentFailed
}

/** Where to go after a Stripe return that did not place the Order. */
async function settleStripeReturn(
  paymentReturn: ReturnOf<"stripe">,
  paths: ReturnPaths,
  searchParams: URLSearchParams,
): Promise<string> {
  const { cartId, hasFailed } = paymentReturn
  const cart = await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${cartId}`, {
      method: "GET",
      query: { fields: "payment_collection.payment_sessions.data" },
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    })
    .then(({ cart }) => cart)
    .catch(() => null)

  const sessions = cart?.payment_collection?.payment_sessions
  if (!hasPaymentSession(sessions, paymentReturn)) return paths.paymentFailed

  await setCartId(cartId)

  // The customer backed out or the bank declined. Stripe puts the PaymentIntent
  // back into `requires_payment_method`, so the Payment Element can mount
  // against it again — return to the payment step and let them retry.
  if (hasFailed) return paths.checkout(paymentRetryParams(searchParams))

  let refusal: CartRefusal | undefined
  try {
    // A refusal is returned; only a placed Order redirects from inside.
    refusal = await placeOrder(cartId)
  } catch (error) {
    unstable_rethrow(error)
    return paths.orderFailed
  }

  // Without a step to recover in, the cart just did not become an Order.
  return recoveryPathOf(refusal, paths) ?? paths.orderFailed
}
