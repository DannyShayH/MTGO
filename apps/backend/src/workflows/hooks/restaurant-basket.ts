import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  addToCartWorkflow,
  completeCartWorkflow,
  createCartWorkflow,
  updateCartWorkflow,
} from "@medusajs/medusa/core-flows"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import type { IFlagRouter } from "@medusajs/framework/feature-flags"
import ScheduledDeliveryFeatureFlag from "../../feature-flags/scheduled-delivery"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { isOpeningHoursReleased } from "../opening-hours/present-hours"
import { offeredDeliveryTimes } from "../opening-hours/scheduled-delivery"
import { CHECKOUT_REVIEW_KEY } from "../orders/placed-order-visibility"
import { decideBasketAddition } from "../carts/basket-rules"
import { servesDestination } from "../restaurants/eligibility"
import { findCartAddressProblem } from "../carts/address-rules"
import { withResponseFields } from "../common/response-fields"
import {
  basketRefusal,
  cartVariantIds,
  restaurantsOfVariants,
  ReviewedCart,
  reviewCartBasket,
} from "../carts/review-basket"
import {
  freezePurchaseReview,
  restorePurchaseReview,
} from "../order-operations/purchased-items"

/**
 * Direct Store API calls reach the same rule as the menu: a cart line must be
 * a dish of one Restaurant, so no UI control is needed to enforce it.
 */
addToCartWorkflow.hooks.validate(async ({ input }, { container }) => {
  const incoming = cartVariantIds(input.items)
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: ["id", "items.variant_id"],
      filters: { id: input.cart_id },
    })
  const existing = cartVariantIds((data[0] as ReviewedCart | undefined)?.items)
  const owners = await restaurantsOfVariants(container, [
    ...new Set([...incoming, ...existing]),
  ])
  const basket = existing.map((id) => owners.get(id) ?? null)
  for (const variantId of incoming) {
    const owner = owners.get(variantId) ?? null
    const decision = decideBasketAddition(basket, owner)
    if (decision === "not_a_dish")
      throw basketRefusal("basket_not_a_dish", MedusaError.Types.NOT_ALLOWED)
    if (decision === "other_restaurant")
      throw basketRefusal(
        "basket_other_restaurant",
        MedusaError.Types.NOT_ALLOWED,
        {
          current_restaurant_id: basket.find(Boolean),
          requested_restaurant_id: owner,
        },
      )
    basket.push(owner)
  }
})

/**
 * Refuses the first unsafe or malformed field of the shipping or billing
 * address a request sends, naming the field, before anything is saved.
 */
function refuseInvalidCartAddresses(input: {
  shipping_address?: unknown
  billing_address?: unknown
}) {
  for (const address of [input.shipping_address, input.billing_address]) {
    if (!address || typeof address !== "object") continue
    const problem = findCartAddressProblem(address as Record<string, unknown>)
    if (problem)
      throw withResponseFields(
        new MedusaError(MedusaError.Types.INVALID_DATA, problem.code),
        { field: problem.field },
      )
  }
}

/** A cart created with an address meets the same address rule. */
createCartWorkflow.hooks.validate(({ input }) => {
  refuseInvalidCartAddresses(input)
})

type DeliveryAreaOfBasket = {
  items?:
    | {
        variant?: {
          product?: {
            restaurant?: {
              id: string
              delivery_area_postal_codes?: { postal_code: string }[] | null
            } | null
          } | null
        } | null
      }[]
    | null
}

/**
 * Every address a cart update sends meets the address rule. Then the address
 * step learns before payment that the basket's Restaurant does
 * not deliver to the postcode, in the request that saves the address. It reads
 * only the delivery area; a closed or inactive Restaurant is still refused at
 * placement. An empty basket is not checked.
 */
updateCartWorkflow.hooks.validate(async ({ input, cart }, { container }) => {
  refuseInvalidCartAddresses(input)
  const postalCode = input.shipping_address?.postal_code
  if (!postalCode) return
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      fields: [
        "items.variant.product.restaurant.id",
        "items.variant.product.restaurant.delivery_area_postal_codes.postal_code",
      ],
      filters: { id: cart.id },
    })
  const restaurant = (data[0] as DeliveryAreaOfBasket | undefined)?.items
    ?.map((item) => item.variant?.product?.restaurant)
    .find(Boolean)
  if (!restaurant) return
  const area = (restaurant.delivery_area_postal_codes ?? []).map(
    ({ postal_code }) => postal_code,
  )
  if (!servesDestination(area, postalCode))
    throw basketRefusal(
      "basket_destination_not_served",
      MedusaError.Types.NOT_ALLOWED,
      { postal_code: postalCode, restaurant_id: restaurant.id },
    )
})

/**
 * Before payment, recheck the whole basket against the Restaurant's current
 * published menu, eligibility and the exact amount rules. It only validates;
 * it never edits the cart.
 */
export async function validateReviewedBasket(
  container: MedusaContainer,
  cart: unknown,
  requirePayment = false,
) {
  const review = await reviewCartBasket(
    container,
    cart as ReviewedCart,
    requirePayment,
  )
  if (review?.issues.length)
    throw basketRefusal(
      "basket_review_required",
      MedusaError.Types.NOT_ALLOWED,
      {
        restaurant_id: review.restaurant_id,
        issues: review.issues,
      },
    )
  return review
}

/**
 * Completion reviews the basket under the cart lock, then freezes the reviewed
 * kitchen facts so placement, even a delayed one, never rereads the menu. A
 * completed cart is not reviewed again and keeps its frozen review.
 */
completeCartWorkflow.hooks.validate(
  async ({ cart }, { container }) => {
    const review = await reviewCartBasket(container, cart as ReviewedCart, true)
    if (!review) return new StepResponse(undefined)
    const storedCart = await container
      .resolve(Modules.CART)
      .retrieveCart((cart as { id: string }).id, { select: ["id", "metadata"] })
    const checkout = storedCart.metadata?.[CHECKOUT_REVIEW_KEY] as
      { version?: number; requested_delivery_at?: unknown } | undefined
    const requested =
      checkout?.version === 2 ? checkout.requested_delivery_at : null
    if (requested != null) {
      const restaurant = await container
        .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        .retrieveRestaurant(review.restaurant_id, {
          relations: ["opening_hours_periods"],
        })
      const instant =
        typeof requested === "string" ? Date.parse(requested) : Number.NaN
      if (
        !container
          .resolve<IFlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
          .isFeatureEnabled(ScheduledDeliveryFeatureFlag.key) ||
        !isOpeningHoursReleased(container) ||
        !restaurant.is_active ||
        !restaurant.is_open ||
        !offeredDeliveryTimes(
          restaurant.opening_hours_periods ?? [],
          new Date(),
        ).some((time) => time.getTime() === instant)
      )
        throw basketRefusal(
          "requested_delivery_time_unavailable",
          MedusaError.Types.NOT_ALLOWED,
        )
    }
    if (review.issues.length)
      throw basketRefusal(
        "basket_review_required",
        MedusaError.Types.NOT_ALLOWED,
        { restaurant_id: review.restaurant_id, issues: review.issues },
      )
    const change = await freezePurchaseReview(
      container,
      (cart as { id: string }).id,
      review.dishes,
    )
    return new StepResponse(undefined, change)
  },
  async (change, { container }) => {
    if (change) await restorePurchaseReview(container, change)
  },
)
