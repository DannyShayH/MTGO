import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { listDishPhotoAttachments } from "../../photos/read-dish-photos"
import { publicPhotoUrls } from "../../photos/public-photo"
import { restaurantNotFound } from "../../restaurants/steps/restaurant-exists"
import { MenuProductRecord, publishedDishNameOf } from "../published-menu"
import { RESTAURANT_PRODUCT_LINK } from "./read-menu"

/**
 * The current name and photo of the basket's dishes (#285), for the cart
 * dropdown, the checkout summary and order history. It reads only the
 * Restaurant's name and its dishes' names: no prices, food information,
 * cover or rating, and photos only for the dishes asked for. A variant that
 * is not a published dish of this Restaurant is left out, so the caller
 * shows the line's own title. An inactive Restaurant answers like an unknown
 * one, as its menu does.
 */
export async function readBasketDishes(
  container: MedusaContainer,
  restaurantId: string,
  variantIds: string[],
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: restaurants }, { data: links }] = await Promise.all([
    query.graph({
      entity: "restaurant",
      fields: ["id", "name", "is_active"],
      filters: { id: restaurantId },
    }),
    query.graph({
      entity: RESTAURANT_PRODUCT_LINK,
      fields: [
        "product.id",
        "product.status",
        "product.menu_dish.name_da",
        "product.menu_dish.name_en",
        "product.menu_dish.publication_committed",
        "product.variants.id",
      ],
      filters: { restaurant_id: restaurantId },
    }),
  ])
  const [restaurant] = restaurants as unknown as {
    id: string
    name: string
    is_active: boolean
  }[]
  if (!restaurant?.is_active) throw restaurantNotFound()
  const wanted = new Set(variantIds)
  const dishes = (
    links as unknown as {
      product?: (MenuProductRecord & { id: string }) | null
    }[]
  ).flatMap(({ product }) => {
    const dish = product && publishedDishNameOf(product)
    return product && dish && wanted.has(dish.variant_id)
      ? [{ product_id: product.id, ...dish }]
      : []
  })
  const photos = new Map(
    (
      await listDishPhotoAttachments(
        container,
        restaurantId,
        dishes.map(({ product_id }) => product_id),
      )
    ).map((photo) => [photo.resource_id, publicPhotoUrls(photo)]),
  )
  return {
    restaurant: { id: restaurant.id, name: restaurant.name },
    dishes: dishes.map(({ product_id, variant_id, name }) => ({
      variant_id,
      name,
      photo: photos.get(product_id) ?? null,
    })),
  }
}

export const readBasketDishesStep = createStep(
  "read-basket-dishes",
  async (
    input: { restaurant_id: string; variant_ids: string[] },
    { container },
  ) =>
    new StepResponse(
      await readBasketDishes(container, input.restaurant_id, input.variant_ids),
    ),
)
