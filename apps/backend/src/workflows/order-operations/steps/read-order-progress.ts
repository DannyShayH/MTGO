import type { IFlagRouter } from "@medusajs/framework/feature-flags"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import ArrivalEstimateFeatureFlag from "../../../feature-flags/arrival-estimate"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { DELIVERY_MODULE } from "../../../modules/delivery"
import type DeliveryModuleService from "../../../modules/delivery/service"
import type { TerminalOutcome } from "../../../modules/delivery/models/intended-delivery"
import { ORDER_OPERATION_MODULE } from "../../../modules/order-operation"
import type OrderOperationModuleService from "../../../modules/order-operation/service"
import type {
  CancellationCategory,
  OrderOperationState,
} from "../../../modules/order-operation/models/order-operation"
import {
  iso,
  cancellationOutcome,
  CancellationOutcome,
  refundOutcomesOf,
  RefundOutcomeView,
} from "../outcomes"
import { customerActions, type CustomerOrderAction } from "../rules"
import { orderNotFound } from "./read-restaurant-orders"
import {
  customerLocation,
  customerLocationSample,
} from "../../delivery/customer-location"
import { orderOperationLock } from "../locks"
import { readFeedbackEligibility } from "../../feedback/eligibility"
import { fingerprintOf } from "../../delivery/delivery-feed"
import {
  arrivalEstimate,
  estimateAnchor,
  estimateBasisOf,
  PLATFORM_DEFAULTS,
  type ArrivalEstimateFacts,
} from "../arrival-estimate"
import { calculateCustomerDistance } from "../../delivery/customer-distance"
import { restaurantPace } from "../restaurant-pace"

/**
 * A deterministic digest of what the Customer's tracking read shows (#215),
 * so the tracking feed can say "changed" without saying what. It covers the
 * recorded values only: the caller passes the read without its server
 * time, and the read carries no continuously changing age (the page derives
 * that itself).
 */
function trackingChangeToken(recorded: Record<string, unknown>) {
  return fingerprintOf([JSON.stringify(recorded)])
}

type Row = {
  order_id: string
  state: OrderOperationState
  placed_at: Date | string | null
  requested_delivery_at: Date | string | null
  accepted_at: Date | string | null
  preparation_started_at: Date | string | null
  ready_at: Date | string | null
  cancelled_at: Date | string | null
  cancellation_category: CancellationCategory | null
  acceptance_deadline: Date | string | null
}

/**
 * The committed delivery milestones (#161; spec #48 story 64), for #50's
 * timeline: responsibility, pickup and the terminal outcome. Who the agent
 * is, the retry identities and internal reasons are never part of it.
 * Null until a delivery exists, that is before acceptance.
 */
export type DeliveryProgress = {
  assigned_at: string | null
  picked_up_at: string | null
  /** The confirmed handover; only a delivered outcome has one. */
  delivered_at: string | null
  /** Recorded end time for any terminal delivery outcome. */
  ended_at: string | null
  outcome: TerminalOutcome | null
} | null

type Moment = Date | string | null

/** The delivery fields `deliveryProgressOf` reads. */
export const DELIVERY_PROGRESS_FIELDS = [
  "assigned_at",
  "picked_up_at",
  "terminal_outcome",
  "terminal_at",
]

/** The Customer's milestones of one delivery, shared with #166's delivery read. */
export function deliveryProgressOf(record: {
  assigned_at: Moment
  picked_up_at: Moment
  terminal_outcome: TerminalOutcome | null
  terminal_at: Moment
}): NonNullable<DeliveryProgress> {
  return {
    assigned_at: iso(record.assigned_at),
    picked_up_at: iso(record.picked_up_at),
    delivered_at:
      record.terminal_outcome === "delivered" ? iso(record.terminal_at) : null,
    ended_at: record.terminal_outcome ? iso(record.terminal_at) : null,
    outcome: record.terminal_outcome,
  }
}

/**
 * What the owning Customer sees of their Order's progress (#143): factual
 * milestones (placement, acceptance and, since #146, preparation start and
 * food readiness), the cancellation category and the refund outcome. Staff
 * identities and the internal rejection note are never part of it.
 */
export type OrderProgress = {
  order_id: string
  state: OrderOperationState
  placed_at: string | null
  requested_delivery_at?: string
  accepted_at: string | null
  preparation_started_at: string | null
  ready_at: string | null
  /** What the Customer may do now, decided at the server's time (#145). */
  available_actions: CustomerOrderAction[]
  cancellation: CancellationOutcome
  refund: RefundOutcomeView
  delivery: DeliveryProgress
}

export type OrderProgressRead = { progress: OrderProgress; server_time: string }

/** The Order's current progress, read fresh from its durable record. */
export async function readOrderProgress(
  container: MedusaContainer,
  order_id: string,
): Promise<OrderProgressRead> {
  const [found] = await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .listOrderOperations(
      { order_id },
      {
        select: [
          "order_id",
          "state",
          "placed_at",
          "requested_delivery_at",
          "accepted_at",
          "preparation_started_at",
          "ready_at",
          "cancelled_at",
          "cancellation_category",
          "acceptance_deadline",
        ],
        take: 1,
      },
    )
  const row = found as unknown as Row | undefined
  if (!row) throw orderNotFound()
  const refunds = await refundOutcomesOf(container, [row.order_id])
  const [record] = await container
    .resolve<DeliveryModuleService>(DELIVERY_MODULE)
    .listIntendedDeliveries(
      { order_id: row.order_id },
      {
        select: [...DELIVERY_PROGRESS_FIELDS, "claim_deadline"],
        take: 1,
      },
    )
  const now = new Date()
  const progress: OrderProgress = {
    order_id: row.order_id,
    state: row.state,
    placed_at: iso(row.placed_at),
    ...(row.requested_delivery_at
      ? { requested_delivery_at: iso(row.requested_delivery_at)! }
      : {}),
    accepted_at: iso(row.accepted_at),
    preparation_started_at: iso(row.preparation_started_at),
    ready_at: iso(row.ready_at),
    available_actions: customerActions(row, now),
    cancellation: cancellationOutcome({
      ...row,
      claim_deadline: record?.claim_deadline,
    }),
    refund: refunds.get(row.order_id) ?? null,
    delivery: record ? deliveryProgressOf(record) : null,
  }
  return { progress, server_time: now.toISOString() }
}

/**
 * The Order's Arrival estimate, from its Restaurant's recent pace (#308).
 * The pace is read only for an Order that has an estimate at all.
 */
async function readArrivalEstimate(
  container: MedusaContainer,
  restaurant_id: string | undefined,
  facts: ArrivalEstimateFacts,
  now: Date,
) {
  const anchor = estimateAnchor(facts)
  const basis =
    anchor && restaurant_id
      ? estimateBasisOf(
          await restaurantPace(
            container.resolve<OrderOperationModuleService>(
              ORDER_OPERATION_MODULE,
            ),
            restaurant_id,
            new Date(anchor.at),
          ),
        )
      : PLATFORM_DEFAULTS
  return arrivalEstimate(facts, now, basis)
}

export const readOrderProgressStep = createStep(
  "read-order-progress",
  async (input: { order_id: string }, { container }) =>
    new StepResponse(await readOrderProgress(container, input.order_id)),
)

/** Customer-safe identity and recorded food progress for tracking. */
export const readOrderTrackingStep = createStep(
  "read-order-tracking",
  async (input: { order_id: string }, { container }) => {
    const lock = orderOperationLock(input.order_id)
    const result = await container.resolve(Modules.LOCKING).execute(
      lock.key,
      async () => {
        const order = await container
          .resolve(Modules.ORDER)
          .retrieveOrder(input.order_id, {
            select: ["id", "metadata"],
          })
        const review = order.metadata?.mtogo_checkout_review as
          { order_language?: unknown } | undefined
        const language = review?.order_language === "en" ? "en" : "da"
        const progress = await readOrderProgress(container, input.order_id)
        const deliveryService =
          container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
        const [record] = await deliveryService.listIntendedDeliveries(
          { order_id: input.order_id },
          {
            select: [
              ...DELIVERY_PROGRESS_FIELDS,
              "restaurant_id",
              "arrived_at",
              "trip_duration_s",
              "destination_latitude",
              "destination_longitude",
            ],
            take: 1,
          },
        )
        const sample = record
          ? await customerLocationSample(deliveryService, input.order_id)
          : null
        const now = new Date()
        const location = customerLocation(record ?? null, sample ?? null, now)
        const delivery = progress.progress.delivery && {
          ...progress.progress.delivery,
          location: {
            ...location,
            distance_m: calculateCustomerDistance(location, record ?? null),
          },
        }
        const { refund } = progress.progress
        const customerRefund = refund && {
          status: refund.status,
          amount_including_vat: refund.amount_including_vat,
          paid_amount_including_vat: refund.paid_amount_including_vat,
          currency_code: refund.currency_code,
          succeeded_at: refund.succeeded_at,
        }
        const feedback_eligibility = await readFeedbackEligibility(
          container,
          input.order_id,
        )
        let followUpStatus = ["settled", "available"].includes(
          feedback_eligibility.status,
        )
          ? "settled"
          : "unknown"
        if (
          progress.progress.state === "cancelled" ||
          (delivery?.outcome && delivery.outcome !== "delivered")
        )
          followUpStatus = "settled"
        if (refund && refund.status !== "succeeded") followUpStatus = "pending"
        const follow_up = { status: followUpStatus }
        // Behind its flag (ADR-0022): with it off the read, and so its
        // change token, is exactly as before. With it on, the estimate is
        // part of what the token covers, so a milestone that moves the
        // window reaches an open page through the tracking feed.
        const estimate = container
          .resolve<IFlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
          .isFeatureEnabled(ArrivalEstimateFeatureFlag.key)
          ? {
              arrival_estimate: await readArrivalEstimate(
                container,
                record?.restaurant_id,
                {
                  ...progress.progress,
                  requested_delivery_at:
                    progress.progress.requested_delivery_at ?? null,
                  picked_up_at: record?.picked_up_at ?? null,
                  arrived_at: record?.arrived_at ?? null,
                  delivery_outcome: record?.terminal_outcome ?? null,
                  trip_duration_s: record?.trip_duration_s ?? null,
                },
                now,
              ),
            }
          : {}
        const tracking = {
          order: { id: order.id, language },
          progress: {
            ...progress.progress,
            delivery,
            refund: customerRefund,
            follow_up,
            feedback_eligibility,
            ...estimate,
          },
        }
        return {
          ...tracking,
          change_token: trackingChangeToken(tracking),
          server_time: now.toISOString(),
        }
      },
      { timeout: lock.timeout, expire: lock.ttl },
    )
    return new StepResponse(result)
  },
)
