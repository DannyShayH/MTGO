import { money } from "./money"
import { openOrderStageLabels, type OpenOrderStage } from "./operations-api"

/** One row of `GET /admin/operations/open-orders` (#293). */
export type OpenOrder = {
  order_id: string
  order_reference: number | null
  restaurant: { id: string; name: string | null }
  stage: OpenOrderStage
  accepted_at: string
  preparation_started_at: string | null
  total: { amount_including_vat: number; currency_code: string } | null
  available_actions: "cancel_with_partial_refund"[]
}

export type OpenOrdersPage = {
  open_orders: OpenOrder[]
  count: number
  limit: number
  offset: number
}

/** "12 min ago", or hours and minutes for older work. */
const describeAge = (acceptedAt: string, now: number) => {
  const minutes = Math.max(
    0,
    Math.floor((now - new Date(acceptedAt).getTime()) / 60_000),
  )
  if (minutes < 60) return `${minutes} min ago`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`
}

/**
 * The text of each column of an Open Orders table row (#313): reference,
 * Restaurant, stage, total paid and time since acceptance. A missing value
 * is named, so no cell is left empty.
 */
export const describeOpenOrder = (order: OpenOrder, now: number) => ({
  reference: `Order #${order.order_reference ?? "unknown"}`,
  restaurant: order.restaurant.name ?? "Unknown Restaurant",
  stage: openOrderStageLabels[order.stage],
  paid: order.total
    ? money(order.total.amount_including_vat, order.total.currency_code)
    : "Not recorded",
  age: describeAge(order.accepted_at, now),
})
