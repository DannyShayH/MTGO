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
import { calculateBonusAwards, monthDueForFinalization } from "./calculation"
import { readBonusMonthFacts } from "./month-facts"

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
 */
async function finalizeBonusMonth(
  container: MedusaContainer,
  month: string,
  cutOffAt: Date,
): Promise<FinalizedMonth> {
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
      const { deliveries, funding } = await readBonusMonthFacts(
        container,
        month,
        cutOffAt,
      )
      const sharing = calculateBonusAwards(
        funding.pool,
        deliveries.flatMap(({ delivery, calculation }) =>
          calculation && delivery.assigned_agent_id
            ? {
                agent_id: delivery.assigned_agent_id,
                points: calculation.points,
                // Nothing refunds a delivered Order yet (#49, #52).
                fully_refunded: false,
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
        balance: funding.balance,
        pool: funding.pool,
        ...sharing,
      })
      return finalizedMonth(result.outcome, result.month)
    },
    { timeout: lock.timeout, expire: lock.ttl },
  )
}

/**
 * A finalized month is a committed milestone with no compensation
 * (ADR-0021): it is never undone, and a retry returns the stored month.
 */
const finalizeAgentBonusesStep = createStep(
  "finalize-agent-bonuses",
  async (input: { now: Date | string }, { container }) => {
    const now = new Date(input.now)
    const month = monthDueForFinalization(now)
    if (!month) return new StepResponse({ finalized: [] as FinalizedMonth[] })
    return new StepResponse({
      finalized: [await finalizeBonusMonth(container, month, now)],
    })
  },
)

/**
 * Finalizes the previous Copenhagen month from 00:00 on the 8th (spec #53
 * §4). The current time is input, so tests and the daily job decide when
 * "now" is; it is also the cut-off. It runs whether or not the `agent_bonus`
 * flag is on.
 */
export const finalizeAgentBonusesWorkflow = createWorkflow(
  "finalize-agent-bonuses",
  function (input: { now: Date | string }) {
    return new WorkflowResponse(finalizeAgentBonusesStep(input))
  },
)
