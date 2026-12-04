import type {
  DeliveryOutcome,
  OrderOperationState,
} from "../../modules/order-operation/models/order-operation"
import type { TerminalOutcome } from "../../modules/delivery/models/intended-delivery"
import { MathBN } from "@medusajs/framework/utils"
import { isActiveOrderState } from "../delivery/assignment-rules"

import type { RefundPercentage } from "../../modules/order-operation/refund-percentages"
import type { OwedRefund } from "./refund-rules"

/** Refusals of an Operator cancellation because of the Order (`NOT_ALLOWED`, 400). */
export const OPERATOR_CANCELLATION_REFUSALS = [
  "order_not_accepted",
  "order_delivered",
  "preparation_not_started",
  "nothing_to_refund",
] as const
export type OperatorCancellationRefusal =
  (typeof OPERATOR_CANCELLATION_REFUSALS)[number]

export type OperatorCancellationDecision =
  | { outcome: "cancel"; category: "operator_cancelled" }
  | { outcome: "already_cancelled" }
  | { outcome: "refused"; code: OperatorCancellationRefusal }

type OrderFacts = {
  state: OrderOperationState
  accepted_at: Date | string | null | undefined
  /** Read only for a partial refund: the Customer shares a prepared-food loss. */
  preparation_started_at?: Date | string | null
  delivery_outcome?: DeliveryOutcome | null
}

/**
 * The Order's delivery, read under the Order's guard by the cancellation and
 * without it by the preview (#311); null when it has none.
 */
export type OperatorCancellationDeliveryFacts = {
  terminal_outcome: TerminalOutcome | null
} | null

/**
 * Whether an operator may cancel the Order with a full refund (#199; spec #49
 * stories 25-39; ADR-0011). After Restaurant acceptance only an operator may
 * cancel, at any unfinished stage: accepted, preparing or ready, whether the
 * delivery is unassigned, assigned or picked up. Before acceptance the
 * Customer's and the Restaurant's own actions stay in charge. A handover
 * already committed on the delivery makes the Order delivered even before the
 * Order has copied it (#204), so a delivered Order is never cancelled. A
 * recorded cancellation is the current outcome for a repeat.
 *
 * With a partial refund (#293; ADR-0025) the Customer bears part of the loss
 * of food already prepared, so an Order whose preparation had not started is
 * refused with `preparation_not_started`; a Full refund stays the way.
 */
export function decideOperatorCancellation(
  order: OrderFacts,
  delivery: OperatorCancellationDeliveryFacts,
  refundPercentage?: RefundPercentage | null,
): OperatorCancellationDecision {
  return decideCancellation(order, delivery, {
    partialRefund: !!refundPercentage,
  })
}

/**
 * Whether an operator may cancel the Order with a partial refund of any
 * share (#293, #314): the Open Orders hint, decided by the same rule without
 * choosing a percentage. A delivery handover not yet copied to the Order is
 * left to the server's decision.
 */
export const canCancelWithPartialRefund = (order: OrderFacts) =>
  decideCancellation(order, null, { partialRefund: true }).outcome === "cancel"

function decideCancellation(
  order: OrderFacts,
  delivery: OperatorCancellationDeliveryFacts,
  { partialRefund }: { partialRefund: boolean },
): OperatorCancellationDecision {
  if (order.state === "cancelled") return { outcome: "already_cancelled" }
  if (
    order.delivery_outcome === "delivered" ||
    delivery?.terminal_outcome === "delivered"
  )
    return { outcome: "refused", code: "order_delivered" }
  if (!order.accepted_at || !isActiveOrderState(order.state))
    return { outcome: "refused", code: "order_not_accepted" }
  if (partialRefund && !order.preparation_started_at)
    return { outcome: "refused", code: "preparation_not_started" }
  return { outcome: "cancel", category: "operator_cancelled" }
}

/**
 * The Operator cancellation rule with the Full refund the Order owes now,
 * shared by the cancellation and its preview (#311). A Partial refund of
 * nothing would cancel without any refund, which stays refused (ADR-0025),
 * and would silently drop the chosen share: `nothing_to_refund`. Without a
 * percentage the owed refund is not read.
 */
export function decideOperatorCancellationWithOwedRefund(
  order: OrderFacts,
  delivery: OperatorCancellationDeliveryFacts,
  owed: OwedRefund | null,
  refundPercentage?: RefundPercentage | null,
): OperatorCancellationDecision {
  const decision = decideOperatorCancellation(order, delivery, refundPercentage)
  if (decision.outcome === "cancel" && refundPercentage && !owed)
    return { outcome: "refused", code: "nothing_to_refund" }
  return decision
}

/**
 * The refund an operator's percentage owes (#293; ADR-0025): that share of
 * everything still refundable, VAT included, rounded once to two decimals
 * with halves away from zero. The retained amount is the rest, so the refund
 * and the retained amount add up to what was still refundable. `paid_amount`
 * is what the Customer paid (#312): the full capture, which an earlier refund
 * outside MTOGO's flows makes larger than refund and retained together.
 */
export function partialRefund(owed: OwedRefund, percentage: RefundPercentage) {
  // bignumber.js ROUND_HALF_UP (4) rounds halves away from zero.
  const amount = MathBN.div(
    MathBN.mult(owed.amount, percentage),
    100,
  ).decimalPlaces(2, 4)
  return {
    payment_id: owed.payment_id,
    currency_code: owed.currency_code,
    amount: amount.toString(),
    retained_amount: MathBN.sub(owed.amount, amount).toString(),
    refund_percentage: percentage,
    paid_amount: owed.paid_amount,
  }
}
