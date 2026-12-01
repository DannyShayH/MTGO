import { z } from "@medusajs/framework/zod"
import { UpdateCart } from "@medusajs/medusa/api/store/carts/validators"

/**
 * The checkout's address step (#285): the fields the storefront's address
 * form saves on the cart, validated as Medusa's own cart update validates
 * them.
 */
export const PostStoreCheckoutAddressSchema = UpdateCart.pick({
  email: true,
  shipping_address: true,
  billing_address: true,
  locale: true,
  metadata: true,
})
export type PostStoreCheckoutAddressBody = z.infer<
  typeof PostStoreCheckoutAddressSchema
>
