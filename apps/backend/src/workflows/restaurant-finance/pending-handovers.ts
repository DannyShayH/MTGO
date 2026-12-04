import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"

/**
 * The delivered Orders among `order_ids` that finance has not accounted
 * for: neither recognized nor recorded as an evidence problem.
 */
export async function unaccountedHandovers(
  container: MedusaContainer,
  order_ids: string[],
  cutoff?: Date,
) {
  if (!order_ids.length) return []
  const finance = container.resolve<RestaurantFinanceModuleService>(
    RESTAURANT_FINANCE_MODULE,
  )
  const unaccounted = new Set(
    await finance.listUnaccountedSources("order_delivered", order_ids, cutoff),
  )
  return order_ids.filter((id) => unaccounted.has(id))
}
