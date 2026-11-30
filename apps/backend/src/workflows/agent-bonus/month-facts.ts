import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createCalculationSharing } from "../../lib/shared-calculation"
import { AGENT_BONUS_MODULE } from "../../modules/agent-bonus"
import type AgentBonusModuleService from "../../modules/agent-bonus/service"
import { financialBasisView } from "../order-operations/financial-basis"
import { exactAmount } from "../restaurant-finance/calculation"
import { copenhagenMonthPeriod } from "../shared/copenhagen-time"
import {
  calculateBonusFunding,
  calculateBonusPoints,
  previousMonth,
} from "./calculation"

/** The finalized month before the one read: its cut-off and Carried loss out. */
export type PreviousBonusMonth = {
  cut_off_at: Date
  carried_loss_out: string
}

/**
 * The stored month before `month`, as the next month's funding needs it,
 * or none while it is not finalized.
 */
export async function readPreviousBonusMonth(
  container: MedusaContainer,
  month: string,
): Promise<PreviousBonusMonth | null> {
  const [previous] = await container
    .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
    .listBonusMonths({ month: previousMonth(month) }, { take: 1 })
  return previous
    ? {
        cut_off_at: previous.cut_off_at,
        carried_loss_out: exactAmount(previous, "carried_loss_out"),
      }
    : null
}

/** The delivered work a Bonus explanation shows and scores. */
export const DELIVERY_FIELDS = [
  "id",
  "order_id",
  "order_reference",
  "assigned_agent_id",
  "picked_up_at",
  "terminal_at",
]

/** A delivered Order's facts as `DELIVERY_FIELDS` reads them. */
export type DeliveryFacts = {
  id: string
  order_id: string
  order_reference: number
  assigned_agent_id: string | null
  picked_up_at: Date | string | null
  terminal_at: Date | string | null
}

/**
 * Scores delivered Orders (spec #53 §2) from their preserved food value,
 * recorded pickup and the agent rating. Only Feedback recorded before a
 * delivery's `recordedBefore` counts, when it has one: finalization's
 * cut-off, which a finalized month's explanation reuses so its points never
 * change. A delivery without a preserved basis or pickup has no calculation.
 */
export async function scoreDeliveries<Delivery extends DeliveryFacts>(
  container: MedusaContainer,
  deliveries: Delivery[],
  recordedBefore: (delivery: Delivery) => Date | undefined,
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const orderIds = deliveries.map((delivery) => delivery.order_id)
  if (!orderIds.length) return []
  const [{ data: operations }, { data: feedback }] = await Promise.all([
    query.graph({
      entity: "order_operation",
      fields: ["order_id", "restaurant_id", "placed_at", "financial_basis"],
      filters: { order_id: orderIds },
    }),
    query.graph({
      entity: "feedback",
      fields: ["order_id", "agent_id", "agent_rating", "created_at"],
      filters: { order_id: orderIds },
    }),
  ])
  const operationsByOrder = new Map(
    operations.map((operation) => [operation.order_id, operation]),
  )
  const feedbackByOrderAndAgent = new Map(
    feedback.map((entry) => [`${entry.order_id}:${entry.agent_id}`, entry]),
  )
  return deliveries.map((delivery) => {
    const operation = operationsByOrder.get(delivery.order_id)
    const basis =
      operation && financialBasisView(operation.financial_basis, operation)
    const entry = feedbackByOrderAndAgent.get(
      `${delivery.order_id}:${delivery.assigned_agent_id}`,
    )
    const cutOff = recordedBefore(delivery)
    const rating =
      entry && (!cutOff || new Date(entry.created_at) < cutOff)
        ? entry.agent_rating
        : null
    const calculation =
      basis?.status === "preserved" && delivery.picked_up_at
        ? calculateBonusPoints(
            basis.food_value_including_vat,
            delivery.picked_up_at,
            rating,
          )
        : null
    return { delivery, calculation }
  })
}

const JOURNAL_FIELDS = [
  "kind",
  "commission",
  "raw_commission",
  "food_credit",
  "raw_food_credit",
  "funded_by",
]

/**
 * Every agent's delivered work in a Copenhagen month, scored, and the
 * month's funding (spec #53 §2, §3). The provisional read and finalization
 * both use it, so their figures never differ in method. With a cut-off, only
 * finance facts and Feedback recorded before it count (spec #53 §4).
 *
 * A finance fact counts in its original month unless that month was
 * finalized before the fact was recorded; it then counts in the earliest
 * month not yet finalized. Months finalize oldest first, so with the previous
 * month finalized those are the facts of earlier months recorded from its
 * cut-off on. The previous month's Carried loss out is this month's Carried
 * loss in; without a finalized previous month (the first bonus month) it is
 * zero and no earlier fact counts here.
 */
export async function readBonusMonthFacts(
  container: MedusaContainer,
  month: string,
  {
    recordedBefore,
    previous,
  }: { recordedBefore?: Date; previous: PreviousBonusMonth | null },
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const period = copenhagenMonthPeriod(month)
  const recorded = (field: string) =>
    recordedBefore ? { [field]: { $lt: recordedBefore } } : {}
  const { data: deliveries } = await query.graph({
    entity: "intended_delivery",
    fields: DELIVERY_FIELDS,
    filters: {
      terminal_outcome: "delivered",
      terminal_at: { $gte: period.starts_at, $lt: period.ends_at },
    },
    pagination: { order: { terminal_at: "DESC", id: "DESC" } },
  })
  const [scored, entries] = await Promise.all([
    scoreDeliveries(container, deliveries, () => recordedBefore),
    // Funding reads only #52's journal (spec #53 §3).
    Promise.all([
      query.graph({
        entity: "finance_journal_entry",
        fields: JOURNAL_FIELDS,
        filters: { original_month: month, ...recorded("posted_at") },
      }),
      previous
        ? query.graph({
            entity: "finance_journal_entry",
            fields: JOURNAL_FIELDS,
            filters: {
              original_month: { $lt: month },
              posted_at: {
                $gte: previous.cut_off_at,
                ...(recordedBefore ? { $lt: recordedBefore } : {}),
              },
            },
          })
        : { data: [] },
    ]).then(([own, late]) => [...own.data, ...late.data]),
  ])
  const funding = calculateBonusFunding(
    entries.map((entry) => ({
      kind: entry.kind,
      commission: exactAmount(entry, "commission"),
      food_credit: exactAmount(entry, "food_credit"),
      funded_by: entry.funded_by,
    })),
    previous?.carried_loss_out ?? "0",
  )
  return { deliveries: scored, funding }
}

/** A month's scored deliveries and funding, as `readBonusMonthFacts` gives them. */
type BonusMonthFacts = Awaited<ReturnType<typeof readBonusMonthFacts>>

const shareProvisionalFacts = createCalculationSharing<BonusMonthFacts>()

/**
 * A month not yet finalized, from every fact recorded so far and the stored
 * month before it, as the agent's estimate and the Admin page calculate it
 * when read. Readers of the same month at about the same time share one
 * calculation that starts after each of them asked (#243), so twenty
 * simultaneous journeys calculate a month about twice instead of twenty
 * times, and every reader still sees all it would have seen alone. Nothing
 * is stored.
 */
export function readProvisionalBonusMonthFacts(
  container: MedusaContainer,
  month: string,
) {
  return shareProvisionalFacts(month, async () =>
    readBonusMonthFacts(container, month, {
      previous: await readPreviousBonusMonth(container, month),
    }),
  )
}
