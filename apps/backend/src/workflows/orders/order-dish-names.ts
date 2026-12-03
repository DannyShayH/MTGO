import { MedusaContainer } from "@medusajs/framework/types"
import {
  orderOperationsOf,
  parsePurchasedItems,
} from "../order-operations/purchased-items"
import type { Bilingual } from "../menu/food-information"

type OrderLine = { variant_id?: string | null }
type OrderWithLines = { id: string; items?: (OrderLine | null)[] | null }
/** An Order's operational record, as far as its purchased names go. */
type PurchaseRecord = { order_id: string; purchased_items?: unknown }

/**
 * Gives each Order line `dish_name`: the dish's Danish and English names as
 * the Customer bought it, saved at placement (#288). Medusa's own line title
 * holds the English name only. `null` when the Order was placed before names
 * were saved; the line's `product_title` is then all there is. Orders read
 * without their lines are left as they are.
 */
export function attachDishNames<O extends OrderWithLines>(
  orders: O[],
  records: PurchaseRecord[],
): O[] {
  const namesByOrder = new Map(
    records.map((record) => [
      record.order_id,
      new Map<string, Bilingual>(
        (parsePurchasedItems(record.purchased_items) ?? []).map((item) => [
          item.variant_id,
          item.name,
        ]),
      ),
    ]),
  )
  return orders.map((order) => {
    if (!Array.isArray(order.items)) return order
    const names = namesByOrder.get(order.id)
    return {
      ...order,
      items: order.items.map((line) =>
        line
          ? {
              ...line,
              dish_name:
                (line.variant_id && names?.get(line.variant_id)) || null,
            }
          : line,
      ),
    }
  })
}

/** Attach purchased dish names and requested delivery times with one indexed query. */
export async function withOrderPurchaseDetails<O extends OrderWithLines>(
  container: MedusaContainer,
  orders: O[],
): Promise<O[]> {
  if (!orders.length) return orders
  const records = await orderOperationsOf(container).listOrderOperations(
    { order_id: orders.map(({ id }) => id) },
    {
      select: ["order_id", "purchased_items", "requested_delivery_at"],
    },
  )
  const named = attachDishNames(orders, records)
  const requested = new Map(
    records.map((record) => [record.order_id, record.requested_delivery_at]),
  )
  return named.map((order) =>
    requested.get(order.id)
      ? { ...order, requested_delivery_at: requested.get(order.id) }
      : order,
  )
}
