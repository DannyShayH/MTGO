import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MathBN } from "@medusajs/framework/utils"
import { AGENT_BONUS_MODULE } from "../../modules/agent-bonus"
import type AgentBonusModuleService from "../../modules/agent-bonus/service"
import { requireAuthorizedDeliveryAgent } from "../delivery/agent-access"
import { exactAmount } from "../restaurant-finance/calculation"
import {
  copenhagenMonthOf,
  copenhagenMonthPeriod,
  copenhagenParts,
} from "../shared/copenhagen-time"
import {
  calculateBonusAmount,
  calculateFinalizedDeliveryAmount,
  sumPoints,
  type BonusCalculation,
} from "./calculation"
import { provisionalMonths } from "./admin-read"
import {
  DELIVERY_FIELDS,
  readProvisionalBonusMonthFacts,
  scoreDeliveries,
  type DeliveryFacts,
} from "./month-facts"

/** How many of the agent's finalized months the page explains, newest first. */
const FINALIZED_MONTHS_SHOWN = 12

/** One explained delivery, as both the provisional and finalized months show it. */
const deliveryRow = (
  delivery: DeliveryFacts,
  calculation: BonusCalculation | null,
  amount: string | null,
) => ({
  id: delivery.id,
  order_reference: delivery.order_reference,
  handover_at: delivery.terminal_at,
  picked_up_at: delivery.picked_up_at,
  calculation,
  amount,
})

/**
 * The total of the agent's final awards for months of a Copenhagen calendar
 * year (spec #53 §5, Q28). A month counts in the year it was earned, so
 * December's award, finalized on 8 January, belongs to December's year.
 * Provisional figures are never stored, so they never enter it.
 */
async function readFinalTotal(
  bonus: AgentBonusModuleService,
  agent_id: string,
  year: number,
) {
  const awards = await bonus.listBonusAwards({
    agent_id,
    month: { $gte: `${year}-01`, $lte: `${year}-12` },
  })
  return {
    year,
    amount: awards
      .reduce(
        (sum, award) => MathBN.add(sum, exactAmount(award, "amount")),
        MathBN.convert(0),
      )
      .toString(),
  }
}

/** One finalized delivery's explanation, before its amount at the stored rate. */
type FinalizedExplanation = ReturnType<typeof deliveryRow>

/**
 * The agent's latest finalized months with an award, newest first (spec #53
 * §5). Each shows the stored award and the deliveries it counts as
 * finalization stored them, priced at the month's stored DKK per point, so
 * neither the explanation nor its count ever changes.
 */
async function readFinalizedAgentMonths(
  container: MedusaContainer,
  bonus: AgentBonusModuleService,
  agent_id: string,
) {
  const awards = await bonus.listBonusAwards(
    { agent_id },
    { order: { month: "DESC" }, take: FINALIZED_MONTHS_SHOWN },
  )
  if (!awards.length) return []
  const awardMonths = awards.map(({ month }) => month)
  const [months, stored] = await Promise.all([
    bonus.listBonusMonths({ month: awardMonths }),
    bonus.listBonusDeliveries(
      { agent_id, month: awardMonths },
      { order: { handover_at: "DESC", id: "DESC" } },
    ),
  ])
  const monthsByName = new Map(months.map((record) => [record.month, record]))
  const explained = new Map<string, FinalizedExplanation[]>()
  const explain = (month: string, explanation: FinalizedExplanation) =>
    explained.set(month, [...(explained.get(month) ?? []), explanation])
  for (const row of stored)
    explain(row.month, {
      id: row.delivery_id,
      order_reference: row.order_reference,
      handover_at: row.handover_at,
      picked_up_at: row.picked_up_at,
      calculation: {
        food_value: exactAmount(row, "food_value"),
        time_bonus: row.time_bonus,
        rating_bonus: row.rating_bonus,
        points: exactAmount(row, "points"),
      },
      amount: null,
    })
  const unstored = awards.filter(
    ({ month, delivery_count }) => delivery_count > 0 && !explained.has(month),
  )
  for (const { month, explanation } of await explainUnstoredMonths(
    container,
    agent_id,
    new Map(
      unstored.flatMap(({ month }) => {
        const record = monthsByName.get(month)
        return record ? [[month, record.cut_off_at] as const] : []
      }),
    ),
  ))
    explain(month, explanation)
  // Every award is stored with its month in one transaction.
  return awards.flatMap((award) => {
    const record = monthsByName.get(award.month)
    if (!record) return []
    const dkkPerPoint =
      record.dkk_per_point === null
        ? null
        : exactAmount(record, "dkk_per_point")
    const finalizedMonth = {
      month: award.month,
      status: "finalized" as const,
      finalized_at: record.finalized_at,
      pool: record.pool === null ? ("none" as const) : ("funded" as const),
      award: {
        amount: exactAmount(award, "amount"),
        points: exactAmount(award, "points"),
        delivery_count: award.delivery_count,
      },
      deliveries: (explained.get(award.month) ?? []).map((explanation) => ({
        ...explanation,
        amount: explanation.calculation
          ? calculateFinalizedDeliveryAmount(
              dkkPerPoint,
              explanation.calculation.points,
            )
          : null,
      })),
    }
    return [finalizedMonth]
  })
}

/**
 * Explains months finalized before their deliveries were stored (#240),
 * by scoring the agent's delivered Orders again with the Feedback recorded
 * before each month's cut-off. Only these older months read live facts.
 */
async function explainUnstoredMonths(
  container: MedusaContainer,
  agent_id: string,
  cutOffs: Map<string, Date>,
) {
  if (!cutOffs.size) return []
  const months = [...cutOffs.keys()].sort((a, b) => a.localeCompare(b))
  const { data: deliveries } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "intended_delivery",
      fields: DELIVERY_FIELDS,
      filters: {
        assigned_agent_id: agent_id,
        terminal_outcome: "delivered",
        terminal_at: {
          $gte: copenhagenMonthPeriod(months[0]).starts_at,
          $lt: copenhagenMonthPeriod(months[months.length - 1]).ends_at,
        },
      },
      pagination: { order: { terminal_at: "DESC", id: "DESC" } },
    })
  // A delivered Order always has its handover time.
  const monthOf = (delivery: DeliveryFacts) =>
    copenhagenMonthOf(new Date(delivery.terminal_at as Date | string))
  const scored = await scoreDeliveries(
    container,
    (deliveries as DeliveryFacts[]).filter((delivery) =>
      cutOffs.has(monthOf(delivery)),
    ),
    (delivery) => cutOffs.get(monthOf(delivery)),
  )
  return scored.map(({ delivery, calculation }) => ({
    month: monthOf(delivery),
    explanation: deliveryRow(delivery, calculation, null),
  }))
}

/**
 * The months before the current one not yet finalized that the page shows
 * (#289): normally last month from the 1st until it is finalized on the 8th,
 * and a second one only after a missed run.
 */
const EARLIER_PROVISIONAL_MONTHS_SHOWN = 2

/**
 * The agent's own points and estimate for a month not yet finalized,
 * calculated when read and never stored. Every agent's delivered work that
 * month shares the pool by all points so far, but only the caller's own
 * figures leave here. Once the month before it is finalized, that month's
 * Carried loss and the facts recorded since its cut-off count here.
 */
async function readProvisionalAgentMonth(
  container: MedusaContainer,
  month: string,
  agentId: string,
  now: Date,
) {
  const {
    deliveries: scoredDeliveries,
    funding: { pool },
  } = await readProvisionalBonusMonthFacts(container, month)
  const sumDeliveryPoints = (rows: typeof scoredDeliveries) =>
    sumPoints(rows.flatMap(({ calculation }) => calculation?.points ?? []))
  const allPoints = sumDeliveryPoints(scoredDeliveries)
  const agentDeliveries = scoredDeliveries.filter(
    ({ delivery }) => delivery.assigned_agent_id === agentId,
  )
  const agentDeliveriesWithPoints = agentDeliveries.filter(
    ({ calculation }) => calculation,
  )
  const estimate = calculateBonusAmount(
    pool,
    allPoints,
    sumDeliveryPoints(agentDeliveriesWithPoints),
  )
  return {
    month,
    calculated_at: now.toISOString(),
    status: "provisional" as const,
    pool: pool === null ? ("none" as const) : ("funded" as const),
    estimate:
      estimate === null
        ? null
        : {
            amount: estimate,
            delivery_count: agentDeliveriesWithPoints.length,
          },
    deliveries: agentDeliveries.map(({ delivery, calculation }) =>
      deliveryRow(
        delivery,
        calculation,
        // Approximate: this delivery's points at the current DKK per point.
        calculation
          ? calculateBonusAmount(pool, allPoints, calculation.points)
          : null,
      ),
    ),
  }
}

/**
 * Every read starts at once (#285): the access check, the open months, the
 * current month, the finalized months and the year's total. Earlier open
 * months start as soon as the open months are known. Nothing leaves before
 * the access check passed.
 */
const readAgentBonusStep = createStep(
  "read-agent-bonus",
  async (input: { agent_id: string }, { container }) => {
    const now = new Date()
    const month = copenhagenMonthOf(now)
    const bonus = container.resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
    const reads = Promise.all([
      readProvisionalAgentMonth(container, month, input.agent_id, now),
      provisionalMonths(container, now).then((open) =>
        Promise.all(
          open
            .filter((earlier) => earlier < month)
            .slice(0, EARLIER_PROVISIONAL_MONTHS_SHOWN)
            .map((earlier) =>
              readProvisionalAgentMonth(
                container,
                earlier,
                input.agent_id,
                now,
              ),
            ),
        ),
      ),
      readFinalizedAgentMonths(container, bonus, input.agent_id),
      readFinalTotal(bonus, input.agent_id, copenhagenParts(now).year),
    ])
    // A refused agent's reads still settle, so none fails unobserved.
    reads.catch(() => undefined)
    await requireAuthorizedDeliveryAgent(container, input.agent_id)
    const [current, earlier_provisional, finalized, final_total] = await reads
    return new StepResponse({
      ...current,
      // Months before this one not finalized yet, newest first (#289).
      earlier_provisional,
      // Decided months and the year's total of their awards (#240).
      finalized,
      final_total,
    })
  },
)

export const readAgentBonusWorkflow = createWorkflow(
  "read-agent-bonus",
  function (input: { agent_id: string }) {
    return new WorkflowResponse(readAgentBonusStep(input))
  },
)
