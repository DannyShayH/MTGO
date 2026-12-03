"use server"

import { sdk } from "@lib/config"
import medusaError from "@lib/util/medusa-error"
import { httpStatus } from "@dtc/logging"
import { logUpstreamFailure } from "@lib/logger"
import { refusalOf, type CartRefusal } from "./cart-refusal"
import { HttpTypes } from "@medusajs/types"
import { revalidateTag } from "next/cache"
import { redirect } from "next/navigation"
import {
  getAuthHeaders,
  getCacheOptions,
  getCacheTag,
  getCartId,
  removeCartId,
  setCartId,
} from "./cookies"
import { settleBasketChange } from "./basket-cache"
import { BASKET_CART_FIELDS } from "./cart-fields"
import { getRegion } from "./regions"
import { explainBasketReview } from "./basket-review"
import { getLocale } from "./locale-actions"
import { retrieveCustomer } from "./current-customer"
import { retrieveBasketDishes } from "./basket-dishes"
import { basketVariantIds, restaurantIdOfCart } from "@lib/util/basket"
import {
  CHECKOUT_REVIEW_METADATA_KEY,
  createReviewedCheckout,
  isLocale,
  reviewedCheckoutIsComplete,
  validateCustomerAddress,
  type ReviewedCheckoutAddress,
  normalizeCustomerPhone,
} from "@dtc/i18n"

/**
 * Retrieves a cart by its ID. If no ID is provided, it will use the cart ID from the cookies.
 * @param cartId - optional - The ID of the cart to retrieve.
 * @returns The cart object if found, or null if not found.
 */
export async function retrieveCart(
  cartId?: string,
  fields?: string,
  options?: { fresh?: boolean },
) {
  const id = cartId || (await getCartId())
  fields ??= BASKET_CART_FIELDS

  if (!id) {
    return null
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = options?.fresh ? undefined : await getCacheOptions("carts")

  return await sdk.client
    .fetch<HttpTypes.StoreCartResponse>(`/store/carts/${id}`, {
      method: "GET",
      query: {
        fields,
      },
      headers,
      ...(next ? { next } : { cache: "no-store" }),
    })
    .then(({ cart }: { cart: HttpTypes.StoreCart }) => cart)
    .catch(() => null)
}

export async function getOrSetCart(countryCode: string) {
  const region = await getRegion(countryCode)

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  let cart = await retrieveCart(undefined, "id,region_id")

  const headers = {
    ...(await getAuthHeaders()),
  }

  if (!cart) {
    const locale = await getLocale()
    const cartResp = await sdk.store.cart.create(
      { region_id: region.id, locale: locale || undefined },
      {},
      headers,
    )
    cart = cartResp.cart

    // In a server action, setting the cookie renders the page; the menu opens
    // the basket through `/[countryCode]/cart/open` first (#266).
    await setCartId(cart.id)
  }

  if (cart && cart?.region_id !== region.id) {
    // The caller settles the basket change (`settleBasketChange`, #266).
    await sdk.store.cart.update(cart.id, { region_id: region.id }, {}, headers)
  }

  return cart
}

export async function updateCart(data: HttpTypes.StoreUpdateCart) {
  const cartId = await getCartId()

  if (!cartId) {
    throw new Error("No existing cart found, please create one before updating")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.cart
    .update(cartId, data, {}, headers)
    .then(async ({ cart }: { cart: HttpTypes.StoreCart }) => {
      const cartCacheTag = await getCacheTag("carts")
      revalidateTag(cartCacheTag, { expire: 0 })

      const fulfillmentCacheTag = await getCacheTag("fulfillment")
      revalidateTag(fulfillmentCacheTag, { expire: 0 })

      return cart
    })
    .catch((error) => {
      // A stable refusal code is the backend's message (`cart-refusal.ts`).
      // The address step explains an unserved postcode on its field (#272).
      if (
        error instanceof Error &&
        error.message === "basket_destination_not_served"
      ) {
        logUpstreamFailure({ status: httpStatus(error) })
        throw new Error(error.message)
      }
      return medusaError(error)
    })
}

export async function addToCart({
  variantId,
  quantity,
  countryCode,
}: {
  variantId: string
  quantity: number
  countryCode: string
}) {
  if (!variantId) {
    throw new Error("Missing variant ID when adding to cart")
  }

  const cart = await getOrSetCart(countryCode)

  if (!cart) {
    throw new Error("Error retrieving or creating cart")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  await sdk.store.cart
    .createLineItem(
      cart.id,
      {
        variant_id: variantId,
        quantity,
      },
      {},
      headers,
    )
    // The header basket reads the basket again; no page render (#266).
    .then(() => settleBasketChange())
    .catch(medusaError)
}

/** Expires the cached basket after a checkout step, rendering the page. */
async function expireBasket() {
  revalidateTag(await getCacheTag("carts"), { expire: 0 })
}

/**
 * A basket line change: the basket as it is now, for the header basket and the
 * phone basket bar (null when the backend did not send it), or the refusal.
 */
export type BasketChange = CartRefusal | { cart: HttpTypes.StoreCart | null }

/**
 * Sets a basket line's quantity. A refusal is returned, not thrown, so the
 * stepper can explain it in a production build too (#252).
 */
export async function updateLineItem({
  lineId,
  quantity,
  isPageRefreshed,
}: {
  lineId: string
  quantity: number
  /** Only the basket page renders again (`basketChangeRefreshesPage`, #266). */
  isPageRefreshed?: boolean
}): Promise<BasketChange> {
  const cartId = await getCartId()
  if (!lineId || !cartId) return { error: { code: "order_not_placed" } }

  let cart: HttpTypes.StoreCart
  try {
    ;({ cart } = await sdk.store.cart.updateLineItem(
      cartId,
      lineId,
      { quantity },
      { fields: BASKET_CART_FIELDS },
      await getAuthHeaders(),
    ))
  } catch (error) {
    return refusalOf(error, "order_not_placed")
  }
  await settleBasketChange({ isPageRefreshed })
  return { cart }
}

/**
 * Removes a basket line. Delivery is always included at one price, so the
 * shipping options need no expiry here; only the cart does (#252). A refusal
 * is returned, not thrown.
 */
export async function deleteLineItem(
  lineId: string,
  /** Only the basket page renders again (`basketChangeRefreshesPage`, #266). */
  options: { isPageRefreshed?: boolean } = {},
): Promise<BasketChange> {
  const cartId = await getCartId()
  if (!lineId || !cartId) return { error: { code: "line_not_removed" } }

  let cart: HttpTypes.StoreCart | undefined
  try {
    ;({ parent: cart } = await sdk.store.cart.deleteLineItem(
      cartId,
      lineId,
      { fields: BASKET_CART_FIELDS },
      await getAuthHeaders(),
    ))
  } catch (error) {
    return refusalOf(error, "line_not_removed")
  }
  await settleBasketChange(options)
  return { cart: cart ?? null }
}

export async function setShippingMethod({
  cartId,
  shippingMethodId,
}: {
  cartId: string
  shippingMethodId: string
}) {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.cart
    .addShippingMethod(cartId, { option_id: shippingMethodId }, {}, headers)
    .then(async () => {
      const cartCacheTag = await getCacheTag("carts")
      revalidateTag(cartCacheTag, { expire: 0 })
    })
    .catch(medusaError)
}

/**
 * Starts the payment for the cart's current total. A refusal is returned, not
 * thrown, so the payment step can explain it in a production build (#252).
 */
export async function initiatePaymentSession(
  cart: HttpTypes.StoreCart,
  data: HttpTypes.StoreInitializePaymentSession,
): Promise<CartRefusal | undefined> {
  try {
    await sdk.store.payment.initiatePaymentSession(
      cart,
      data,
      {},
      await getAuthHeaders(),
    )
  } catch (error) {
    return refusalOf(error, "order_not_placed")
  }
  await expireBasket()
}

export async function applyPromotions(codes: string[]) {
  const cartId = await getCartId()

  if (!cartId) {
    throw new Error("No existing cart found")
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.store.cart
    .update(cartId, { promo_codes: codes }, {}, headers)
    .then(async () => {
      const cartCacheTag = await getCacheTag("carts")
      revalidateTag(cartCacheTag, { expire: 0 })

      const fulfillmentCacheTag = await getCacheTag("fulfillment")
      revalidateTag(fulfillmentCacheTag, { expire: 0 })
    })
    .catch(medusaError)
}

export async function submitPromotionForm(
  currentState: unknown,
  formData: FormData,
) {
  const code = formData.get("code") as string
  try {
    await applyPromotions([code])
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}

// TODO: Pass a POJO instead of a form entity here
/**
 * The address step's refusal of a postcode the basket's Restaurant does not
 * serve (#272), with what the Customer needs to choose another way on.
 */
export type UnservedDestination = {
  code: "basket_destination_not_served"
  postal_code: string
  /** `null` when the Restaurant could not be read; the text then says "the Restaurant". */
  restaurant_name: string | null
}

/**
 * The basket Restaurant's name, read only after a refusal, so a served
 * address costs no extra request.
 */
async function basketRestaurantName(cart: HttpTypes.StoreCart) {
  const restaurantId = restaurantIdOfCart(cart)
  if (!restaurantId) return null
  const dishes = await retrieveBasketDishes(
    restaurantId,
    basketVariantIds(cart.items),
  )
  return dishes?.restaurant.name ?? null
}

export async function setAddresses(currentState: unknown, formData: FormData) {
  let nextStep = "delivery"
  try {
    if (!formData) {
      throw new Error("No form data found when setting addresses")
    }
    const cartId = await getCartId()
    if (!cartId) {
      throw new Error("No existing cart found when setting addresses")
    }

    // The form only holds text inputs, so every entry is a string
    const field = (name: string) => String(formData.get(name) ?? "").trim()

    // Independent reads, asked together: the address step waited on each
    // backend round trip in turn (#253).
    const [customer, cart] = await Promise.all([
      retrieveCustomer(),
      retrieveCart(cartId),
    ])
    if (!customer) throw new Error("checkout_customer_required")

    const orderLanguage = field("order_language")
    if (!isLocale(orderLanguage)) throw new Error("customer_language_invalid")

    const data: HttpTypes.StoreUpdateCart = {
      shipping_address: {
        first_name: field("shipping_address.first_name"),
        last_name: field("shipping_address.last_name"),
        address_1: field("shipping_address.address_1"),
        address_2: field("shipping_address.address_2"),
        company: field("shipping_address.company"),
        postal_code: field("shipping_address.postal_code"),
        city: field("shipping_address.city"),
        country_code: field("shipping_address.country_code"),
        province: field("shipping_address.province"),
        // A Danish number is typed after a fixed "+45"; it is stored in full.
        phone: normalizeCustomerPhone(field("shipping_address.phone")),
      },
      email: field("email"),
    }

    const address = data.shipping_address as ReviewedCheckoutAddress
    const addressError = validateCustomerAddress(address)
    if (addressError) throw new Error(addressError)

    if (!cart || cart.customer_id !== customer.id) {
      throw new Error("checkout_cart_not_owned")
    }

    const review = createReviewedCheckout(
      {
        customer_id: customer.id,
        destination: address,
        contact: {
          first_name: address.first_name,
          last_name: address.last_name,
          phone: address.phone,
          email: field("email"),
        },
        order_language: orderLanguage,
        requested_delivery_at: field("requested_delivery_at") || null,
      },
      new Date().toISOString(),
    )
    if (!reviewedCheckoutIsComplete(review)) {
      throw new Error("checkout_review_incomplete")
    }

    const sameAsBilling = formData.get("same_as_billing")
    if (sameAsBilling === "on") data.billing_address = data.shipping_address

    if (sameAsBilling !== "on")
      data.billing_address = {
        first_name: field("billing_address.first_name"),
        last_name: field("billing_address.last_name"),
        address_1: field("billing_address.address_1"),
        address_2: "",
        company: field("billing_address.company"),
        postal_code: field("billing_address.postal_code"),
        city: field("billing_address.city"),
        country_code: field("billing_address.country_code"),
        province: field("billing_address.province"),
        phone: normalizeCustomerPhone(field("billing_address.phone")),
      }
    const billingError = validateCustomerAddress(
      data.billing_address as ReviewedCheckoutAddress,
    )
    if (billingError) throw new Error(billingError)
    // The address and the included delivery are saved in one call (#285).
    let saved: { delivery_included: boolean }
    try {
      saved = await sdk.client.fetch<{ delivery_included: boolean }>(
        `/store/carts/${cartId}/checkout-address`,
        {
          method: "POST",
          body: {
            ...data,
            locale: orderLanguage,
            metadata: {
              ...(cart.metadata ?? {}),
              [CHECKOUT_REVIEW_METADATA_KEY]: review,
            },
          },
          headers: await getAuthHeaders(),
        },
      )
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "basket_destination_not_served"
      ) {
        logUpstreamFailure({ status: httpStatus(error) })
        return {
          code: "basket_destination_not_served",
          postal_code: address.postal_code,
          restaurant_name: await basketRestaurantName(cart),
        } satisfies UnservedDestination
      }
      // Throws: a Customer address refusal keeps its code, any other failure
      // becomes the generic message, as the separate cart update gave them.
      return await medusaError(error)
    } finally {
      revalidateTag(await getCacheTag("carts"), { expire: 0 })
      revalidateTag(await getCacheTag("fulfillment"), { expire: 0 })
    }
    if (saved.delivery_included) nextStep = "payment"
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }

  redirect(
    `/${formData.get("shipping_address.country_code")}/checkout?step=${nextStep}`,
  )
}

/**
 * Places the Order for the cart (by default the cookie's) and goes to its
 * confirmation. A refusal is returned, not thrown, because a production build
 * replaces a thrown server-action message with "Minified React error #441"
 * (#252). A basket review carries the explanation naming the changed dishes.
 */
export async function placeOrder(
  cartId?: string,
): Promise<CartRefusal | undefined> {
  const id = cartId || (await getCartId())
  if (!id) return { error: { code: "order_not_placed" } }

  let completion: HttpTypes.StoreCompleteCartResponse
  try {
    completion = await sdk.store.cart.complete(id, {}, await getAuthHeaders())
  } catch (error) {
    const refusal = refusalOf(error, "order_not_placed")
    // A basket review names the changed dishes in the Customer's language.
    if (refusal.error.code === "basket_review_required")
      refusal.error.detail = await explainBasketReview(id)
    // The checkout renders again, so the delivery details offer the times
    // that qualify now in place of the refused one (#301).
    if (refusal.error.code === "requested_delivery_time_unavailable")
      await expireBasket()
    return refusal
  }
  await expireBasket()
  if (completion.type !== "order")
    return { error: { code: "order_not_placed" } }

  revalidateTag(await getCacheTag("orders"), { expire: 0 })
  await removeCartId()
  const countryCode =
    completion.order.shipping_address?.country_code?.toLowerCase()
  redirect(`/${countryCode}/order/${completion.order.id}/confirmed`)
}

/**
 * Updates the countrycode param and revalidates the regions cache
 * @param regionId
 * @param countryCode
 */
export async function updateRegion(countryCode: string, currentPath: string) {
  const cartId = await getCartId()
  const region = await getRegion(countryCode)

  if (!region) {
    throw new Error(`Region not found for country code: ${countryCode}`)
  }

  if (cartId) {
    await updateCart({ region_id: region.id })
    const cartCacheTag = await getCacheTag("carts")
    revalidateTag(cartCacheTag, { expire: 0 })
  }

  const regionCacheTag = await getCacheTag("regions")
  revalidateTag(regionCacheTag, { expire: 0 })

  const productsCacheTag = await getCacheTag("products")
  revalidateTag(productsCacheTag, { expire: 0 })

  redirect(`/${countryCode}${currentPath}`)
}

/** Offered times are absent while the Feature is disabled. */
export async function retrieveDeliveryTimes(cartId: string) {
  try {
    const result = await sdk.client.fetch<{
      times: { at: string; label: string }[]
    }>(`/store/carts/${cartId}/delivery-times`, {
      headers: await getAuthHeaders(),
      cache: "no-store",
    })
    return result.times
  } catch (error) {
    if (httpStatus(error) === 404) return []
    throw error
  }
}
