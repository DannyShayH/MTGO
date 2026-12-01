import "server-only"
import { cache } from "react"
import { FetchError } from "@medusajs/js-sdk"
import { sdk } from "@lib/config"
import { logUpstreamFailure } from "@lib/logger"
import type { CustomerOpeningPeriod, PublicFoodRating } from "@dtc/i18n"
import type { PhotoUrls } from "@lib/util/photo-urls"

type Bilingual = { da: string; en: string }

export type MenuDish = {
  /** Stable dish identity. */
  id: string
  /** The one sellable variant an Order line refers to. */
  variant_id: string
  revision: number
  name: Bilingual
  description: Bilingual | null
  /** Kroner including VAT and delivery, shown as given: 95.5 is DKK 95.50. */
  price: { amount: number; currency_code: "dkk"; includes_tax: true }
  is_sold_out: boolean
  photo: PhotoUrls | null
  food_information: {
    allergens:
      | { status: "unknown" }
      | {
          status: "supplied"
          contains: DeclaredAllergen[]
          may_contain: DeclaredAllergen[]
          none_declared: boolean
        }
    labels: {
      code: string
      name: Bilingual
      description: Bilingual
      state: "yes" | "no" | "unknown"
    }[]
  }
}

export type DeclaredAllergen = {
  number: number
  code: string
  name: Bilingual
  details: { code: string; name: Bilingual }[]
}

export type MenuCategory = {
  id: string
  revision: number
  name: Bilingual
  dishes: MenuDish[]
}

export type RestaurantMenu = {
  restaurant: {
    id: string
    name: string
    /** The Restaurant's area, as on the homepage card. */
    address_city: string
    /** Cuisine codes from the fixed list (#279), in its order; may be empty. */
    cuisines: string[]
    /** Plain text under the name (#284); English falls back to Danish. */
    description: Bilingual | null
    /** Food ratings of the last 12 months; `null` below 10 ratings. */
    food_rating: PublicFoodRating
    cover: PhotoUrls | null
    is_open: boolean
    receiving_new_orders: boolean
    reason: string | null
    /** The week's opening hours (#274); absent without hours or before release. */
    opening_hours?: CustomerOpeningPeriod[]
    /** When a closed Restaurant opens next, by its hours; absent otherwise. */
    next_opening_at?: string
  }
  categories: MenuCategory[]
}

/**
 * The current menu of an active Restaurant, never from a cross-request cache,
 * so a saved change shows on the next visit (ADR-0012). `null` when the
 * Restaurant does not exist or is not on MTOGO right now; any other failure
 * is thrown. The page and its metadata both ask for it, so it is read once
 * per server request and shared (#206).
 */
export const retrieveRestaurantMenu = cache(
  async (restaurantId: string): Promise<RestaurantMenu | null> => {
    try {
      return await sdk.client.fetch<RestaurantMenu>(
        `/store/restaurants/${encodeURIComponent(restaurantId)}/menu`,
        { method: "GET", cache: "no-store" },
      )
    } catch (error) {
      if (error instanceof FetchError && error.status === 404) return null
      logUpstreamFailure({
        status: error instanceof FetchError ? error.status : undefined,
      })
      throw error
    }
  },
)
