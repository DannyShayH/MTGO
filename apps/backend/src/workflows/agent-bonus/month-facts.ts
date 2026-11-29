import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { financialBasisView } from "../order-operations/financial-basis"
import { exactAmount } from "../restaurant-finance/calculation"
import { copenhagenMonthPeriod } from "../shared/copenhagen-time"
import { calculateBonusFunding, calculateBonusPoints } from "./calculation"

/**
 * Every agent's delivered work in a Copenhagen month, scored, and the
 * month's funding (spec #53 §2, §3). The provisional read and finalization
 * both use it, so their figures never differ in method. With a cut-off, only
 * finance facts and Feedback recorded before it count (spec #53 §4).
 */
export async function readBonusMonthFacts(
  container: MedusaContainer,
  month: string,
  recordedBefore?: Date,
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const period = copenhagenMonthPeriod(month)
  const recorded = (field: string) =>
    recordedBefore ? { [field]: { $lt: recordedBefore } } : {}
  const { data: deliveries } = await query.graph({
    entity: "intended_delivery",
    fields: [
      "id",
      "order_id",
      "order_reference",
      "assigned_agent_id",
      "picked_up_at",
      "terminal_at",
    ],
    filters: {
      terminal_outcome: "delivered",
      terminal_at: { $gte: period.starts_at, $lt: period.ends_at },
    },
    pagination: { order: { terminal_at: "DESC", id: "DESC" } },
  })
  const orderIds = deliveries.map((delivery) => delivery.order_id)
  /** Rows about the delivered Orders; none to look up without any. */
  const readForDeliveredOrders = async <Row>(
    read: (order_id: string[]) => Promise<{ data: Row[] }>,
  ) => (orderIds.length ? (await read(orderIds)).data : [])
  const [operations, feedback, entries] = await Promise.all([
    readForDeliveredOrders((order_id) =>
      query.graph({
        entity: "order_operation",
        fields: ["order_id", "restaurant_id", "placed_at", "financial_basis"],
        filters: { order_id },
      }),
    ),
    readForDeliveredOrders((order_id) =>
      query.graph({
        entity: "feedback",
        fields: ["order_id", "agent_id", "agent_rating"],
        filters: { order_id, ...recorded("created_at") },
      }),
    ),
    // Funding reads only #52's journal, each fact in its original month
    // (spec #53 §3).
    query
      .graph({
        entity: "finance_journal_entry",
        fields: [
          "kind",
          "commission",
          "raw_commission",
          "food_credit",
          "raw_food_credit",
          "funded_by",
        ],
        filters: { original_month: month, ...recorded("posted_at") },
      })
      .then(({ data }) => data),
  ])
  const operationsByOrder = new Map(
    operations.map((operation) => [operation.order_id, operation]),
  )
  const ratingsByOrderAndAgent = new Map(
    feedback.map((entry) => [
      `${entry.order_id}:${entry.agent_id}`,
      entry.agent_rating,
    ]),
  )
  const scored = deliveries.map((delivery) => {
    const operation = operationsByOrder.get(delivery.order_id)
    const basis =
      operation && financialBasisView(operation.financial_basis, operation)
    const calculation =
      basis?.status === "preserved" && delivery.picked_up_at
        ? calculateBonusPoints(
            basis.food_value_including_vat,
            delivery.picked_up_at,
            ratingsByOrderAndAgent.get(
              `${delivery.order_id}:${delivery.assigned_agent_id}`,
            ) ?? null,
          )
        : null
    return { delivery, calculation }
  })
  const funding = calculateBonusFunding(
    entries.map((entry) => ({
      kind: entry.kind,
      commission: exactAmount(entry, "commission"),
      food_credit: exactAmount(entry, "food_credit"),
      funded_by: entry.funded_by,
    })),
  )
  return { deliveries: scored, funding }
}
