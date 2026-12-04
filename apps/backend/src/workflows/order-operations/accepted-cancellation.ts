import type { MedusaContainer } from "@medusajs/framework/types"
import { ORDER_OPERATION_MODULE } from "../../modules/order-operation"
import type OrderOperationModuleService from "../../modules/order-operation/service"
import type {
  CancellationCategory,
  OrderOperationState,
} from "../../modules/order-operation/models/order-operation"
import { endDeliveryForOrder } from "../delivery/terminal"
import { owedRefund, purchasedFood } from "./cancellation"
import { logOrderCancelled } from "./cancellation-log"
import { preparedFoodCredit } from "./unassigned-cancellation-rules"
import { partialRefund } from "./operator-cancellation-rules"
import type { RefundPercentage } from "../../modules/order-operation/refund-percentages"

/** The guarded record as both cancellations after acceptance re-read it. */
export type AcceptedOrderRecord = {
  id: string
  restaurant_id: string
  state: OrderOperationState
  revision: number
  preparation_started_at: Date | null
  ready_at: Date | null
}

export type AcceptedCancellation = {
  record: AcceptedOrderRecord
  order_id: string
  now: Date
  cancelled_by: string
  category: CancellationCategory
  note: string | null
  /** Preparation started before this moment is prepared food. */
  prepared_before: Date | string
  /** An operator's Partial refund (#293); a Full refund when left out. */
  refund_percentage?: RefundPercentage | null
}

/**
 * The commit shared by every cancellation after Restaurant acceptance: the
 * unassigned deadline (#162) and the operator's Cancel with full refund
 * (#199) or with partial refund (#293). Run under the Order's guard once the caller's rule decided
 * `cancel`. In one transaction, before any provider is contacted, it records
 * the cancellation, the Customer's Full or Partial refund obligation and, when
 * preparation had started, the one MTOGO-funded prepared-food credit. Still
 * under the guard, the delivery ends as `cancelled` by the same actor through
 * the shared terminal boundary (#161). There is no compensation (ADR-0021);
 * settlement follows. Not committed means a concurrent change won the guarded
 * write.
 */
export async function commitAcceptedCancellation(
  container: MedusaContainer,
  cancellation: AcceptedCancellation,
): Promise<
  { committed: false } | { committed: true; has_food_credit: boolean }
> {
  const { record, order_id, now } = cancellation
  const food = await purchasedFood(container, order_id)
  const credit = preparedFoodCredit(
    record,
    food.lines,
    food.currency_code,
    cancellation.prepared_before,
  )
  const owed = await owedRefund(container, order_id)
  const percentage = cancellation.refund_percentage
  const committed = await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .cancelWithRefundObligation({
      id: record.id,
      order_id,
      revision: record.revision,
      state: record.state,
      cancelled_at: now,
      cancelled_by: cancellation.cancelled_by,
      category: cancellation.category,
      note: cancellation.note,
      refund: owed && percentage ? partialRefund(owed, percentage) : owed,
      food_credit: credit && { ...credit, reason: cancellation.category },
    })
  if (!committed) return { committed: false }
  logOrderCancelled(container, {
    order_id,
    restaurant_id: record.restaurant_id,
    cancelled_by: cancellation.cancelled_by,
    category: cancellation.category,
  })
  await endDeliveryForOrder(container, {
    order_id,
    outcome: "cancelled",
    actor_id: cancellation.cancelled_by,
    now,
  })
  return { committed: true, has_food_credit: !!credit }
}
