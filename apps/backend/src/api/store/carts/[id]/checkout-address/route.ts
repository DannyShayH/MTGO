import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  setCheckoutAddressWorkflow,
  type CheckoutAddressInput,
} from "../../../../../workflows/carts/checkout-address"
import type { PostStoreCheckoutAddressBody } from "../../validators"

/**
 * The checkout's address step (#285): the address and the included delivery
 * in one call, so the payment step follows one request instead of three.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<PostStoreCheckoutAddressBody>,
  res: MedusaResponse,
) {
  const { result } = await setCheckoutAddressWorkflow(req.scope).run({
    input: {
      cart_id: req.params.id,
      // Validated as Medusa's own cart update; it casts the same way.
      update: req.validatedBody as CheckoutAddressInput["update"],
    },
  })
  res.json(result)
}
