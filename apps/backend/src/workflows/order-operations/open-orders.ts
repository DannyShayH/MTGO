import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { ORDER_OPERATION_MODULE } from "../../modules/order-operation"
import type OrderOperationModuleService from "../../modules/order-operation/service"
import type { OpenOrderStage } from "../../modules/order-operation/service"
import type { OrderOperationState } from "../../modules/order-operation/models/order-operation"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { iso } from "./outcomes"
import { decideOperatorCancellation } from "./operator-cancellation-rules"

/** The Orders an operator may cancel after acceptance (#199, #293). */
const ACCEPTED_STATES: OrderOperationState[] = [
  "accepted",
  "preparing",
  "ready",
]

type OpenRecord = {
  order_id: string
  restaurant_id: string
  state: OrderOperationState
  accepted_at: Date | string
  preparation_started_at: Date | string | null
  delivery_assigned_at: Date | string | null
  delivery_picked_up_at: Date | string | null
}

/**
 * Where an accepted Open Order is, by the same rule the Open Orders by stage
 * count applies in the database (#259): pickup first, then the kitchen
 * state, then the copied assignment. Only accepted Orders are listed, so
 * `awaiting_acceptance` never arises here.
 */
export function openOrderStage(record: {
  state: OrderOperationState
  delivery_assigned_at: Date | string | null
  delivery_picked_up_at: Date | string | null
}): Exclude<OpenOrderStage, "awaiting_acceptance"> {
  if (record.delivery_picked_up_at) return "picked_up"
  if (record.state === "accepted" || record.state === "preparing")
    return "accepted_or_preparing"
  if (!record.delivery_assigned_at) return "ready_unassigned"
  return "assigned_not_picked_up"
}

export type OpenOrderRow = {
  order_id: string
  order_reference: number | null
  restaurant: { id: string; name: string | null }
  stage: OpenOrderStage
  accepted_at: string
  preparation_started_at: string | null
  total: { amount_including_vat: number; currency_code: string } | null
  /** Cancel with partial refund only for prepared food (#293; ADR-0025). */
  available_actions: "cancel_with_partial_refund"[]
}

export type ListOpenOrdersInput = { limit: number; offset: number }

/**
 * The Operations page's Open Orders table (#293): every accepted Order not
 * cancelled and without a delivery outcome, across all Restaurants, oldest
 * acceptance first, one page at a time. The server's guarded rule still
 * decides each cancellation; the action shown is only a hint.
 */
export async function listOpenAcceptedOrders(
  container: MedusaContainer,
  { limit, offset }: ListOpenOrdersInput,
) {
  const [records, count] = (await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .listAndCountOrderOperations(
      {
        state: ACCEPTED_STATES,
        accepted_at: { $ne: null },
        delivery_outcome: null,
      },
      {
        select: [
          "order_id",
          "restaurant_id",
          "state",
          "accepted_at",
          "preparation_started_at",
          "delivery_assigned_at",
          "delivery_picked_up_at",
        ],
        order: { accepted_at: "ASC", id: "ASC" },
        take: limit,
        skip: offset,
      },
    )) as unknown as [OpenRecord[], number]
  if (!records.length) return { open_orders: [], count, limit, offset }
  const [{ data: orders }, restaurants] = await Promise.all([
    container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: ["id", "display_id", "total", "currency_code"],
      filters: { id: records.map(({ order_id }) => order_id) },
    }),
    container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .listRestaurants(
        { id: [...new Set(records.map((r) => r.restaurant_id))] },
        { select: ["id", "name"], take: null },
      ),
  ])
  const orderById = new Map(
    (
      orders as unknown as {
        id: string
        display_id: number
        total: unknown
        currency_code: string
      }[]
    ).map((order) => [order.id, order]),
  )
  const names = new Map(restaurants.map((r) => [r.id, r.name]))
  const openOrders: OpenOrderRow[] = records.map((record) => {
    const order = orderById.get(record.order_id)
    return {
      order_id: record.order_id,
      order_reference: order?.display_id ?? null,
      restaurant: {
        id: record.restaurant_id,
        name: names.get(record.restaurant_id) ?? null,
      },
      stage: openOrderStage(record),
      accepted_at: new Date(record.accepted_at).toISOString(),
      preparation_started_at: iso(record.preparation_started_at),
      total: order
        ? {
            amount_including_vat: Number(order.total),
            currency_code: order.currency_code,
          }
        : null,
      // The guarded rule itself, so the hint never drifts from what the
      // server will decide (a delivery handover not yet copied aside).
      available_actions:
        decideOperatorCancellation(record, null, 25).outcome === "cancel"
          ? ["cancel_with_partial_refund"]
          : [],
    }
  })
  return { open_orders: openOrders, count, limit, offset }
}
