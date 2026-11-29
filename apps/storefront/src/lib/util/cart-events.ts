import type { HttpTypes } from "@medusajs/types"
import type { CartChange, CartDelta } from "./pending-cart"

export const CART_UPDATED_EVENT = "medusa:cart-updated"

/** A basket change shown at the tap, before the cart read that holds it (#203). */
export const CART_CHANGE_EVENT = "mtogo:cart-change"

let basketVersion = 0

/** Counts the basket changes made in this tab, for `RefreshRestoredPage` (#266). */
export const currentBasketVersion = () => basketVersion

/**
 * Lets client-loaded cart UI refresh after a mutation on statically rendered
 * pages. A basket action that answered with the basket passes it on, so the
 * listeners show it without reading the cart again (#266).
 */
export const notifyCartUpdated = (cart?: HttpTypes.StoreCart | null) => {
  basketVersion++
  window.dispatchEvent(
    new CustomEvent<CartUpdated>(CART_UPDATED_EVENT, {
      detail: { cart: cart ?? undefined },
    }),
  )
}

type CartUpdated = { cart?: HttpTypes.StoreCart }

/**
 * The basket after a change: the one the action answered with, or a read of
 * it when the event came without one.
 */
export const basketAfter =
  (event: Event, read: () => Promise<HttpTypes.StoreCart | null>) => () => {
    const cart = (event as CustomEvent<CartUpdated>).detail?.cart
    return cart ? Promise.resolve(cart) : read()
  }

const announce = (change: CartChange) =>
  window.dispatchEvent(new CustomEvent(CART_CHANGE_EVENT, { detail: change }))

let lastId = 0

/**
 * Counts a change on the badge and the basket bar now. Call `settle` once the
 * server confirmed it (then `notifyCartUpdated`), or `fail` to take it back.
 * A removal names its line, so the basket hides it at the tap too (#252).
 */
export function beginCartChange(
  delta: CartDelta,
  options: { removesLine?: string } = {},
) {
  const id = `change_${++lastId}`
  announce({ type: "begin", id, delta, removesLine: options.removesLine })
  return {
    settle: () => announce({ type: "settle", id }),
    fail: () => announce({ type: "fail", id }),
  }
}
