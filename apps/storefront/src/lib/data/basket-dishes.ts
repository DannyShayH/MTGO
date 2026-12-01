"use server"

import { sdk } from "@lib/config"

type Bilingual = { da: string; en: string }

export type BasketDishes = {
  restaurant: { id: string; name: string }
  /** The current name and photo of each dish, by its variant. */
  dishes: Record<string, { name: Bilingual; photoUrl: string | null }>
}

type BasketDishesResponse = {
  restaurant: { id: string; name: string }
  dishes: {
    variant_id: string
    name: Bilingual
    photo: { url: string } | null
  }[]
}

/**
 * The basket shows dishes as the menu does: their names in the Customer's
 * language and their photos, which live in MTOGO's photo store rather than
 * on the Medusa line item. Only the basket's own dishes are read, not the
 * whole menu (#285). `null` when they cannot be read; the lines then show
 * their own titles.
 */
export async function retrieveBasketDishes(
  restaurantId: string,
  variantIds: string[],
): Promise<BasketDishes | null> {
  if (!variantIds.length) return null
  try {
    const { restaurant, dishes } = await sdk.client.fetch<BasketDishesResponse>(
      `/store/restaurants/${encodeURIComponent(restaurantId)}/basket-dishes`,
      { method: "GET", query: { variant_id: variantIds }, cache: "no-store" },
    )
    return {
      restaurant,
      dishes: Object.fromEntries(
        dishes.map((dish) => [
          dish.variant_id,
          { name: dish.name, photoUrl: dish.photo?.url ?? null },
        ]),
      ),
    }
  } catch {
    return null
  }
}
