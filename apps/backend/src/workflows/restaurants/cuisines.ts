import { MedusaError } from "@medusajs/framework/utils"

/**
 * The fixed cuisine list (#279), in the homepage's chip order. The Danish and
 * English names live with the same codes in `@dtc/i18n` (`CUISINE_CODES`), so
 * a new cuisine is added in both places.
 */
export const RESTAURANT_CUISINES = [
  "pizza",
  "burger",
  "sushi",
  "asian",
  "thai",
  "indian",
  "italian",
  "middle_eastern",
  "mediterranean",
  "latin_american",
  "danish",
  "seafood",
  "grill",
  "vegetarian",
  "african",
  "cafe",
] as const

export type RestaurantCuisine = (typeof RESTAURANT_CUISINES)[number]

export const RESTAURANT_CUISINE_UNKNOWN = "restaurant_cuisine_unknown"

/**
 * The chosen cuisines once each, in the list's order, so every reader shows
 * them alike. Anything outside the list is refused, never dropped.
 */
export function normalizeCuisines(
  codes: readonly string[],
): RestaurantCuisine[] {
  if (
    codes.some(
      (code) => !RESTAURANT_CUISINES.includes(code as RestaurantCuisine),
    )
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "A cuisine is not on the fixed list.",
      RESTAURANT_CUISINE_UNKNOWN,
    )
  return RESTAURANT_CUISINES.filter((code) => codes.includes(code))
}
