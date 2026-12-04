import type { MedusaContainer } from "@medusajs/framework/types"
import { ORDER_OPERATION_MODULE } from "../../modules/order-operation"
import type OrderOperationModuleService from "../../modules/order-operation/service"
import type { CancellationCategory } from "../../modules/order-operation/models/order-operation"
import type { RefundOutcome } from "../../modules/order-operation/models/refund-obligation"
import type { RefundPercentage } from "../../modules/order-operation/refund-percentages"
import { DELIVERY_MODULE } from "../../modules/delivery"
import type DeliveryModuleService from "../../modules/delivery/service"

/** A stored timestamp as ISO text, or null when it was never recorded. */
export const iso = (value: Date | string | null | undefined) =>
  value ? new Date(value).toISOString() : null

export type CancellationFacts = {
  cancelled_at?: Date | string | null
  cancellation_category?: CancellationCategory | null
  acceptance_deadline?: Date | string | null
  /** The delivery's authoritative claim deadline, when it had accepted work. */
  claim_deadline?: Date | string | null
}

/** When a cancellation took effect: an automatic one at its deadline. */
function effectiveAt(facts: CancellationFacts): string | null {
  if (facts.cancellation_category === "acceptance_timeout")
    return iso(facts.acceptance_deadline)
  // The delivery stored its claim deadline from the Release time (#162, #299).
  if (facts.cancellation_category === "unassigned_timeout")
    return iso(facts.claim_deadline)
  return null
}

/**
 * The cancellation as anyone authorized may see it: no free-text reason.
 * `cancelled_at` is when the server processed it; `effective_at` is when it
 * took effect. They differ for a timeout recovered after downtime (#144),
 * which took effect at the acceptance deadline, and for unassigned work
 * (#162), which took effect at the delivery's claim deadline.
 */
export type CancellationOutcome = {
  category: CancellationCategory
  cancelled_at: string
  effective_at: string
} | null

export const cancellationOutcome = (
  facts: CancellationFacts,
): CancellationOutcome => {
  if (!facts.cancelled_at || !facts.cancellation_category) return null
  const cancelled_at = iso(facts.cancelled_at)!
  return {
    category: facts.cancellation_category,
    cancelled_at,
    effective_at: effectiveAt(facts) || cancelled_at,
  }
}

/** Each Order's delivery claim deadline, with one indexed query on `order_id`. */
export async function claimDeadlinesOf(
  container: MedusaContainer,
  orderIds: string[],
): Promise<Map<string, Date | string>> {
  if (!orderIds.length) return new Map()
  const rows = await container
    .resolve<DeliveryModuleService>(DELIVERY_MODULE)
    .listIntendedDeliveries(
      { order_id: orderIds },
      { take: null, select: ["order_id", "claim_deadline"] },
    )
  return new Map(rows.map((row) => [row.order_id, row.claim_deadline]))
}

type ObligationRow = {
  order_id: string
  status: RefundOutcome
  amount: unknown
  currency_code: string
  refund_percentage: RefundPercentage | null
  retained_amount: unknown
  paid_amount: unknown
  last_attempted_at: Date | string | null
  succeeded_at: Date | string | null
}

/**
 * The minimal refund outcome (#143). A failed refund stays `failed`, so it
 * reads as still owed and never as money returned. A Partial refund (#293)
 * carries its percentage and the amount retained, both null for a Full one.
 */
export type RefundOutcomeView = {
  status: RefundOutcome
  amount_including_vat: number
  currency_code: string
  refund_percentage: RefundPercentage | null
  retained_amount_including_vat: number | null
  /** What the Customer paid, shown beside a Partial refund; null for a Full one. */
  paid_amount_including_vat: number | null
  last_attempted_at: string | null
  succeeded_at: string | null
} | null

const toRefundView = (row: ObligationRow): RefundOutcomeView => ({
  status: row.status,
  amount_including_vat: Number(row.amount),
  currency_code: row.currency_code,
  refund_percentage: row.refund_percentage ?? null,
  retained_amount_including_vat:
    row.retained_amount == null ? null : Number(row.retained_amount),
  // Recorded at cancellation (#312), so a retry or a later refund never moves it.
  paid_amount_including_vat:
    row.paid_amount == null ? null : Number(row.paid_amount),
  last_attempted_at: iso(row.last_attempted_at),
  succeeded_at: iso(row.succeeded_at),
})

/** Each Order's refund outcome, with one indexed query on `order_id`. */
export async function refundOutcomesOf(
  container: MedusaContainer,
  orderIds: string[],
): Promise<Map<string, RefundOutcomeView>> {
  if (!orderIds.length) return new Map()
  const rows = (await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .listRefundObligations(
      { order_id: orderIds },
      {
        select: [
          "order_id",
          "status",
          "amount",
          "currency_code",
          "refund_percentage",
          "retained_amount",
          "paid_amount",
          "last_attempted_at",
          "succeeded_at",
        ],
      },
    )) as unknown as ObligationRow[]
  return new Map(rows.map((row) => [row.order_id, toRefundView(row)]))
}

/**
 * The prepared-food credit owed to the Restaurant (#162; ADR-0006): full food
 * value excluding VAT, funded by MTOGO, no commission. A statement or bank
 * payout is not implied.
 */
export type FoodCreditView = {
  amount_excluding_vat: number
  currency_code: string
  funded_by: "mtogo"
} | null

/** Each Order's food credit, with one indexed query on `order_id`. */
export async function foodCreditsOf(
  container: MedusaContainer,
  orderIds: string[],
): Promise<Map<string, FoodCreditView>> {
  if (!orderIds.length) return new Map()
  const rows = (await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .listFoodCredits(
      { order_id: orderIds },
      { select: ["order_id", "amount", "currency_code", "funded_by"] },
    )) as unknown as {
    order_id: string
    amount: unknown
    currency_code: string
    funded_by: "mtogo"
  }[]
  return new Map(
    rows.map((row) => [
      row.order_id,
      {
        amount_excluding_vat: Number(row.amount),
        currency_code: row.currency_code,
        funded_by: row.funded_by,
      },
    ]),
  )
}
