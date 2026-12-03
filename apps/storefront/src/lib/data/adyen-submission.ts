import { recoveryStepOf } from "../util/checkout-step.ts"
import type { CartRefusal } from "./cart-refusal"

/** What Drop-in does next after the Customer pays with Adyen. */
export type AdyenPaymentResult =
  | { resultCode: string; action: Record<string, unknown> }
  | { error: string }
  | { refusal: CartRefusal }

/** The part of the cart's Adyen payment session the result is read from. */
export type AdyenSessionState = {
  status: string
  data?: Record<string, unknown>
}

/** The backend calls one Adyen submission makes, in order. */
export type AdyenSubmissionSteps = {
  /** Passes the data Drop-in collected to the payment session. */
  updateSession: () => Promise<void>
  /** Completes the cart; a placed Order redirects by throwing. */
  placeOrder: () => Promise<CartRefusal | undefined>
  /** Reads the payment session again after placement did not finish. */
  readSession: () => Promise<AdyenSessionState | undefined>
  /** Throws again what Next.js must handle, such as the redirect. */
  rethrow: (error: unknown) => void
}

export const DECLINED_ERROR =
  "Your payment was declined. Please try again or use a different payment method."
export const GENERIC_ERROR =
  "We couldn't process your payment. Please try again or use a different payment method."

/**
 * Updates the Adyen payment session and places the Order, which redirects to
 * its confirmation. Otherwise, returns the action Drop-in has to handle, such
 * as a 3D Secure challenge, or an error to show. A refusal that a checkout step
 * recovers, such as a refused requested delivery time, is returned as `refusal`
 * for the caller to open that step; it is never thrown here (#301).
 */
export async function settleAdyenSubmission(
  steps: AdyenSubmissionSteps,
): Promise<AdyenPaymentResult> {
  let refusal: CartRefusal | undefined
  try {
    await steps.updateSession()
    refusal = await steps.placeOrder()
  } catch (error) {
    steps.rethrow(error)
  }

  // Other refusals read as before: the session says what went wrong.
  if (refusal && recoveryStepOf(refusal.error.code)) return { refusal }

  const session = await steps.readSession()
  const data = session?.data

  if (session?.status === "requires_more" && data?.action) {
    return {
      resultCode: data.result_code as string,
      action: data.action as Record<string, unknown>,
    }
  }

  return {
    error: session?.status === "error" ? DECLINED_ERROR : GENERIC_ERROR,
  }
}
