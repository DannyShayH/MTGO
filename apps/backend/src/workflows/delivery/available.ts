import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { DELIVERY_MODULE } from "../../modules/delivery"
import type DeliveryModuleService from "../../modules/delivery/service"
import { ORDER_OPERATION_MODULE } from "../../modules/order-operation"
import type OrderOperationModuleService from "../../modules/order-operation/service"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import type { MedusaContainer } from "@medusajs/framework/types"
import { requireAuthorizedDeliveryAgent } from "./agent-access"
import { CLAIM_WINDOW_MS, isActiveOrderState } from "./assignment-rules"
import { unassignedAttentionDueAt } from "./attention-rules"
import { distanceKm } from "./distance"
import { releaseTime } from "../opening-hours/scheduled-delivery"

type DeliveryRecord = Awaited<
  ReturnType<DeliveryModuleService["listIntendedDeliveries"]>
>[number]
type ScanInput = {
  limit: number
  offset: number
  order_id?: string | string[]
}

/**
 * Unassigned work before its deadline on active accepted Orders, oldest
 * release first, in bounded batches. `selected` limits both postal codes
 * (an agent's areas); an operator's read passes none.
 */
export async function scanAvailablePage(
  container: MedusaContainer,
  delivery: DeliveryModuleService,
  input: ScanInput,
  selected: string[] | undefined,
  now: Date,
) {
  const page: {
    record: DeliveryRecord
    state: string
    requestedDeliveryAt: Date | null
  }[] = []
  let cursor = 0
  let eligible = 0
  while (page.length <= input.limit) {
    const records = await delivery.listIntendedDeliveries(
      {
        ...(input.order_id ? { order_id: input.order_id } : {}),
        assigned_agent_id: null,
        ...(selected
          ? { pickup_postal_code: selected, destination_postal_code: selected }
          : {}),
        release_at: { $lte: now },
        claim_deadline: { $gt: now },
      },
      { order: { release_at: "ASC", id: "ASC" }, take: 50, skip: cursor },
    )
    if (!records.length) break
    cursor += records.length
    const operations = await container
      .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
      .listOrderOperations(
        { order_id: records.map(({ order_id }) => order_id) },
        {
          select: ["order_id", "state", "accepted_at", "requested_delivery_at"],
          take: 50,
        },
      )
    const states = new Map(
      operations.map(
        ({ order_id, state, accepted_at, requested_delivery_at }) => [
          order_id,
          accepted_at && isActiveOrderState(state)
            ? { state, requestedDeliveryAt: requested_delivery_at }
            : null,
        ],
      ),
    )
    for (const record of records) {
      const operation = states.get(record.order_id)
      if (!operation) continue
      if (eligible++ < input.offset) continue
      page.push({
        record,
        state: operation.state,
        requestedDeliveryAt: operation.requestedDeliveryAt,
      })
    }
  }
  return page
}

/** What the establishing step created, for its compensation. */
type Created = { id: string; order_id: string } | null

/**
 * Recovery is safe to repeat: order_id is unique and acceptance is never
 * rewritten. A new record is established with its unassigned attention
 * obligation (#158) in one transaction.
 */
export const establishIntendedDeliveryStep = createStep(
  "establish-intended-delivery",
  async (input: { order_id: string }, { container }) => {
    const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const [existing] = await delivery.listIntendedDeliveries(
      { order_id: input.order_id },
      { take: 1 },
    )
    if (existing)
      return new StepResponse<DeliveryRecord | null, Created>(existing, null)
    const operation = container.resolve<OrderOperationModuleService>(
      ORDER_OPERATION_MODULE,
    )
    const [accepted] = await operation.listOrderOperations(
      { order_id: input.order_id },
      { take: 1 },
    )
    if (!accepted?.accepted_at)
      return new StepResponse<DeliveryRecord | null, Created>(null, null)
    const [restaurant] = await container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .listRestaurants({ id: accepted.restaurant_id }, { take: 1 })
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order",
        fields: ["id", "display_id", "shipping_address.postal_code"],
        filters: { id: input.order_id },
      })
    const order = data[0] as unknown as
      | { display_id: number; shipping_address?: { postal_code?: string } }
      | undefined
    if (!restaurant || !order?.shipping_address?.postal_code)
      return new StepResponse<DeliveryRecord | null, Created>(null, null)
    const acceptedAt = new Date(accepted.accepted_at)
    const releaseAt = releaseTime(
      acceptedAt,
      accepted.requested_delivery_at
        ? new Date(accepted.requested_delivery_at)
        : null,
    )
    try {
      const record = await delivery.establishDelivery({
        delivery: {
          order_id: input.order_id,
          restaurant_id: accepted.restaurant_id,
          restaurant_name: restaurant.name,
          pickup_address: `${restaurant.address_street}, ${restaurant.address_postal_code} ${restaurant.address_city}`,
          pickup_postal_code: restaurant.address_postal_code,
          destination_postal_code: order.shipping_address.postal_code,
          order_reference: order.display_id,
          accepted_at: acceptedAt,
          release_at: releaseAt,
          claim_deadline: new Date(releaseAt.getTime() + CLAIM_WINDOW_MS),
        },
        unassigned_attention_due_at: unassignedAttentionDueAt(releaseAt),
      })
      return new StepResponse<DeliveryRecord | null, Created>(record, {
        id: record.id,
        order_id: record.order_id,
      })
    } catch (error) {
      const [concurrent] = await delivery.listIntendedDeliveries(
        { order_id: input.order_id },
        { take: 1 },
      )
      if (concurrent)
        return new StepResponse<DeliveryRecord | null, Created>(
          concurrent,
          null,
        )
      throw error
    }
  },
  async (created: Created, { container }) => {
    if (!created) return
    const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const attention = await delivery.listDeliveryAttentions(
      { order_id: created.order_id },
      { select: ["id"], take: null },
    )
    if (attention.length)
      await delivery.deleteDeliveryAttentions(attention.map(({ id }) => id))
    await delivery.deleteIntendedDeliveries(created.id)
  },
)

const listAvailableStep = createStep(
  "list-available",
  async (
    input: {
      agent_id: string
      postal_codes?: string[]
      limit: number
      offset: number
      order_id?: string
    },
    { container },
  ) => {
    const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
    const agent = await requireAuthorizedDeliveryAgent(
      container,
      input.agent_id,
    )
    const areas = await delivery.listDeliveryAgentAreas(
      { agent_id: agent.id },
      { take: null },
    )
    const approved = areas.map(({ postal_code }) => postal_code)
    const selected = input.postal_codes
      ? input.postal_codes.filter((code) => approved.includes(code))
      : approved
    const now = new Date()
    if (!selected.length)
      return new StepResponse({
        deliveries: [],
        has_more: false,
        limit: input.limit,
        offset: input.offset,
        server_time: now.toISOString(),
      })
    const page = await scanAvailablePage(
      container,
      delivery,
      input,
      selected,
      now,
    )
    return new StepResponse({
      deliveries: page
        .slice(0, input.limit)
        .map(({ record, state, requestedDeliveryAt }) => ({
          id: record.id,
          order_id: record.order_id,
          order_reference: record.order_reference,
          restaurant_name: record.restaurant_name,
          pickup_address: record.pickup_address,
          destination_postal_code: record.destination_postal_code,
          preparation_status: state,
          accepted_at: new Date(record.accepted_at).toISOString(),
          requested_delivery_at: requestedDeliveryAt
            ? new Date(requestedDeliveryAt).toISOString()
            : null,
          claim_deadline: new Date(record.claim_deadline).toISOString(),
          // Only the distance: the destination's coordinates stay here (#191).
          trip_distance_km: distanceKm(record.trip_distance_m),
        })),
      has_more: page.length > input.limit,
      limit: input.limit,
      offset: input.offset,
      server_time: now.toISOString(),
    })
  },
)

export const establishIntendedDeliveryWorkflow = createWorkflow(
  "establish-intended-delivery",
  function (input: { order_id: string }) {
    return new WorkflowResponse(establishIntendedDeliveryStep(input))
  },
)
export const listAvailableDeliveriesWorkflow = createWorkflow(
  "list-available-deliveries",
  function (input: {
    agent_id: string
    postal_codes?: string[]
    limit: number
    offset: number
    order_id?: string
  }) {
    return new WorkflowResponse(listAvailableStep(input))
  },
)
