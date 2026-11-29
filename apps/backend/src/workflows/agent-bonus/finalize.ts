import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { AGENT_BONUS_MODULE } from "../../modules/agent-bonus"
import type AgentBonusModuleService from "../../modules/agent-bonus/service"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"
import {
  calculateBonusAwards,
  latestMonthDueForFinalization,
  monthsFrom,
} from "./calculation"
import { readBonusEvidenceWarning } from "./evidence-warning"
import { readBonusMonthFacts, readPreviousBonusMonth } from "./month-facts"

/**
 * One finalization of a month at a time (spec #53 §4): across workers when
 * Redis provides locking, otherwise within the process. The unique month in
 * storage backs it either way.
 */
const bonusMonthLock = (month: string) => ({
  key: `agent-bonus:${month}`,
  timeout: 30,
  ttl: 120,
})

type FinalizedMonth = {
  outcome: "finalized" | "already_finalized"
  id: string
  month: string
  cut_off_at: Date
  finalized_at: Date
}

/**
 * Finalizes a month once, under its lock. A stored month is returned as it
 * is, so a repeat, a concurrent run or a run after a restart never decides
 * it again. Otherwise `cutOffAt`, the run's start, decides which finance
 * facts and Feedback count; the stored finalization time is when it commits.
 * The stored previous month gives the Carried loss in and the late facts
 * that count here; the first bonus month has none.
 *
 * A concurrent run may have started from another month or earlier. The month
 * is then deferred (`null`) and left to the run that finalized the month
 * before it: when that month is not stored but an earlier month or #52
 * journal fact exists, or when it was finalized after this run's cut-off.
 * Either way this run would miss a Carried loss or count a late fact twice.
 */
async function finalizeBonusMonth(
  container: MedusaContainer,
  month: string,
  cutOffAt: Date,
): Promise<FinalizedMonth | null> {
  const bonus = container.resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
  const stored = async () => {
    const [existing] = await bonus.listBonusMonths({ month }, { take: 1 })
    return existing
  }
  const finalizedMonth = (
    outcome: FinalizedMonth["outcome"],
    record: NonNullable<Awaited<ReturnType<typeof stored>>>,
  ): FinalizedMonth => ({
    outcome,
    id: record.id,
    month: record.month,
    cut_off_at: record.cut_off_at,
    finalized_at: record.finalized_at,
  })
  const lock = bonusMonthLock(month)
  return container.resolve(Modules.LOCKING).execute(
    lock.key,
    async () => {
      const existing = await stored()
      if (existing) return finalizedMonth("already_finalized", existing)
      const previous = await readPreviousBonusMonth(container, month)
      if (
        previous
          ? previous.cut_off_at > cutOffAt
          : await hasEarlierBonusMonthOrFact(container, month)
      )
        return null
      const { deliveries, funding } = await readBonusMonthFacts(
        container,
        month,
        { recordedBefore: cutOffAt, previous },
      )
      const evidenceWarning = await readBonusEvidenceWarning(
        container,
        month,
        cutOffAt,
        deliveries.map(({ delivery }) => delivery.order_id),
      )
      const { awards, ...sharing } = calculateBonusAwards(
        funding.pool,
        deliveries.flatMap(({ delivery, calculation }) =>
          calculation && delivery.assigned_agent_id && delivery.picked_up_at
            ? {
                agent_id: delivery.assigned_agent_id,
                points: calculation.points,
                // Nothing refunds a delivered Order yet (#49, #52).
                fully_refunded: false,
                counted: {
                  delivery_id: delivery.id,
                  order_reference: delivery.order_reference,
                  // A delivered Order always has its handover time.
                  handover_at: new Date(delivery.terminal_at as Date | string),
                  picked_up_at: new Date(delivery.picked_up_at),
                  ...calculation,
                },
              }
            : [],
        ),
      )
      const result = await bonus.finalizeMonth({
        month,
        cut_off_at: cutOffAt,
        commission: funding.commission,
        reversals: funding.reversals,
        compensation: funding.compensation,
        carried_loss_in: funding.carried_loss_in,
        balance: funding.balance,
        pool: funding.pool,
        carried_loss_out: funding.carried_loss_out,
        evidence_warning: evidenceWarning,
        ...sharing,
        // Each award stores the deliveries it counts, so their explanation
        // never changes (spec #53 §5).
        awards: awards.map(({ agent_id, points, amount, deliveries }) => ({
          agent_id,
          points,
          amount,
          deliveries: deliveries.map(({ counted }) => counted),
        })),
      })
      return finalizedMonth(result.outcome, result.month)
    },
    { timeout: lock.timeout, expire: lock.ttl },
  )
}

/**
 * Whether a month before `month` is stored or holds a #52 journal fact,
 * whenever recorded, so `month` cannot be the first bonus month.
 */
async function hasEarlierBonusMonthOrFact(
  container: MedusaContainer,
  month: string,
) {
  const earlier = { $lt: month }
  const [[stored], [fact]] = await Promise.all([
    container
      .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
      .listBonusMonths({ month: earlier }, { select: ["id"], take: 1 }),
    container
      .resolve<RestaurantFinanceModuleService>(RESTAURANT_FINANCE_MODULE)
      .listFinanceJournalEntries(
        { original_month: earlier },
        { select: ["id"], take: 1 },
      ),
  ])
  return Boolean(stored ?? fact)
}

/**
 * The months a run at `now` finalizes, oldest first (spec #53 §4): from the
 * latest stored month, which the run returns as already finalized, or else
 * from the first bonus month, the earliest month with a #52 journal fact
 * recorded before `now`, up to the latest month whose 8th has passed.
 * Without either, nothing is due.
 */
async function monthsToFinalize(container: MedusaContainer, now: Date) {
  const bonus = container.resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
  const [latest] = await bonus.listBonusMonths(
    {},
    { select: ["month"], order: { month: "DESC" }, take: 1 },
  )
  const [earliest] = latest
    ? []
    : await container
        .resolve<RestaurantFinanceModuleService>(RESTAURANT_FINANCE_MODULE)
        .listFinanceJournalEntries(
          { posted_at: { $lt: now } },
          {
            select: ["original_month"],
            order: { original_month: "ASC" },
            take: 1,
          },
        )
  const first = latest?.month ?? earliest?.original_month
  return first ? monthsFrom(first, latestMonthDueForFinalization(now)) : []
}

/**
 * A finalized month is a committed milestone with no compensation
 * (ADR-0021): it is never undone, and a retry returns the stored months.
 * Each month waits for the one before it, whose Carried loss it needs.
 */
const finalizeAgentBonusesStep = createStep(
  "finalize-agent-bonuses",
  async (input: { now: Date | string }, { container }) => {
    const now = new Date(input.now)
    const finalized: FinalizedMonth[] = []
    for (const month of await monthsToFinalize(container, now)) {
      const result = await finalizeBonusMonth(container, month, now)
      // A deferred month's later months wait for it as well.
      if (!result) break
      finalized.push(result)
    }
    return new StepResponse({ finalized })
  },
)

/**
 * Finalizes every Copenhagen month whose 8th has passed at 00:00, oldest
 * first from the first bonus month, so a missed day or a fresh environment
 * catches up on the next run (spec #53 §4). The current time is input, so
 * tests and the daily job decide when "now" is; it is also the cut-off. It
 * runs whether or not the `agent_bonus` flag is on.
 */
export const finalizeAgentBonusesWorkflow = createWorkflow(
  "finalize-agent-bonuses",
  function (input: { now: Date | string }) {
    return new WorkflowResponse(finalizeAgentBonusesStep(input))
  },
)
