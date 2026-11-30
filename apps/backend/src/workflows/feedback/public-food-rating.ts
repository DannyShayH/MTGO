import type { MedusaContainer } from "@medusajs/framework/types"
import { FEEDBACK_MODULE } from "../../modules/feedback"
import type FeedbackModuleService from "../../modules/feedback/service"
import { ratingSummary } from "./rating-summary"
import { lastTwelveMonths } from "./statistics-period"

/**
 * Below this many food ratings in the period a Restaurant shows no number
 * ("New on MTOGO"), so one early rating does not define it (#284).
 */
export const PUBLIC_FOOD_RATING_MIN_COUNT = 10

/** What Customers see of a Restaurant's food: an average and how many gave it. */
export type PublicFoodRating = { average: number; count: number } | null

/**
 * Each listed Restaurant's public food rating from grouped `restaurant_id`,
 * `food_rating` and `count` rows. The average is the same one-decimal rule
 * the partner app shows staff (#249); only the food rating counts, never the
 * experience or agent rating, and no Feedback, Customer or Order leaves here.
 */
export function publicFoodRatings(
  groups: Record<string, unknown>[],
  restaurantIds: string[],
): Map<string, PublicFoodRating> {
  const byRestaurant = new Map<string, Record<string, unknown>[]>()
  for (const group of groups) {
    const id = String(group.restaurant_id)
    byRestaurant.set(id, [...(byRestaurant.get(id) ?? []), group])
  }
  return new Map(
    restaurantIds.map((id) => {
      const { average, count } = ratingSummary(
        byRestaurant.get(id) ?? [],
        "food_rating",
      )
      return [
        id,
        average !== null && count >= PUBLIC_FOOD_RATING_MIN_COUNT
          ? { average, count }
          : null,
      ]
    }),
  )
}

/**
 * The public food rating of each listed Restaurant over the last 12 months of
 * delivered Orders, read in one grouped query however many are listed.
 */
export async function readPublicFoodRatings(
  container: MedusaContainer,
  restaurantIds: string[],
): Promise<Map<string, PublicFoodRating>> {
  // The partner app's "last_12_months" period, so staff see the same number.
  const { from, to } = lastTwelveMonths(new Date())
  const groups = await container
    .resolve<FeedbackModuleService>(FEEDBACK_MODULE)
    .foodRatings({ restaurant_ids: restaurantIds, from, to })
  return publicFoodRatings(groups, restaurantIds)
}
