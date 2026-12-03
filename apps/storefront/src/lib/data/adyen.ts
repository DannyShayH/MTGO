"use server"

import { sdk } from "@lib/config"
import { isAdyen } from "@lib/constants"
import { HttpTypes } from "@medusajs/types"
import { unstable_rethrow } from "next/navigation"
import {
  type AdyenPaymentResult,
  GENERIC_ERROR,
  settleAdyenSubmission,
} from "./adyen-submission"
import { placeOrder } from "./cart"
import { getAuthHeaders, getCartId } from "./cookies"

export type { AdyenPaymentResult }

const getAdyenSession = async (cartId: string) => {
  // The default fields include the payment collection and its sessions. Medusa Cloud's firewall
  // rejects a `fields` query that names `payment_collection` more than once, so none is passed.
  const { cart } = await sdk.client.fetch<HttpTypes.StoreCartResponse>(
    `/store/carts/${cartId}`,
    {
      method: "GET",
      headers: { ...(await getAuthHeaders()) },
      cache: "no-store",
    },
  )

  const session = cart.payment_collection?.payment_sessions?.find((s) =>
    isAdyen(s.provider_id),
  )

  return session && { collectionId: cart.payment_collection!.id, session }
}

/**
 * Passes the data that Adyen's Drop-in collected to the cart's Adyen payment session,
 * then completes the cart, which redirects to the order confirmation once the payment
 * is authorized. Otherwise, returns the action Drop-in has to handle, such as a 3D
 * Secure challenge, or an error to show. A placement refusal that a checkout step
 * recovers, such as a refused requested delivery time, is returned as `refusal`
 * for the caller to open that step (#301); it is never thrown or redirected here.
 */
export async function submitAdyenPayment(
  clientData: Record<string, unknown>,
  cartId?: string,
): Promise<AdyenPaymentResult> {
  const id = cartId || (await getCartId())
  const current = id ? await getAdyenSession(id) : undefined

  if (!id || !current) {
    return { error: GENERIC_ERROR }
  }

  return settleAdyenSubmission({
    updateSession: async () => {
      await sdk.store.payment.updatePaymentSession(
        current.collectionId,
        current.session.id,
        { client_data: clientData },
        {},
        { ...(await getAuthHeaders()) },
      )
    },
    placeOrder: () => placeOrder(id),
    readSession: async () => (await getAdyenSession(id))?.session,
    rethrow: unstable_rethrow,
  })
}
