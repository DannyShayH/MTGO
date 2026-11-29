import type { Context } from "@medusajs/framework/types"
import {
  BigNumber,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"
import BonusMonth from "./models/bonus-month"
import BonusAward from "./models/bonus-award"
import BonusDelivery from "./models/bonus-delivery"

/**
 * The #52 evidence that was incomplete at a month's cut-off (spec #53 §4):
 * each problem code with the number of sources it affects, such as
 * `recognition_pending` for a handover finance had not yet accounted for.
 */
export type BonusEvidenceWarning = {
  problems: { code: string; count: number }[]
}

/** One delivered Order an award counts, as finalization scored it. */
export type FinalizedDelivery = {
  delivery_id: string
  order_reference: number
  handover_at: Date
  picked_up_at: Date
  /** Exact decimal strings in DKK, or points. */
  food_value: string
  time_bonus: boolean
  rating_bonus: boolean
  points: string
}

/** Exact decimal strings in DKK, or points. */
export type MonthFinalization = {
  month: string
  cut_off_at: Date
  commission: string
  reversals: string
  compensation: string
  carried_loss_in: string
  balance: string
  pool: string | null
  all_points: string
  dkk_per_point: string | null
  total_awarded: string
  retained_remainder: string
  carried_loss_out: string
  evidence_warning: BonusEvidenceWarning | null
  /** Each award's delivery count is the number of deliveries it counts. */
  awards: {
    agent_id: string
    points: string
    amount: string
    deliveries: FinalizedDelivery[]
  }[]
}

/** A bigNumber property stores a BigNumber without float rounding. */
const exact = (value: string) => new BigNumber(value) as unknown as number
const exactOrNull = (value: string | null) =>
  value === null ? null : exact(value)

const refuse = async (): Promise<never> => {
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    "A finalized bonus month and its awards cannot be created, changed or removed outside finalization",
    "bonus_month_finalized",
  )
}

/**
 * The agent bonus module (spec #53 §1, §4). It owns only finalized months and
 * their awards; delivery, Feedback and finance facts stay with their modules.
 * `finalizeMonth` is the one write: the generated create, update, delete and
 * restore methods refuse, so a finalized month never changes.
 */
class AgentBonusModuleService extends MedusaService({
  BonusMonth,
  BonusAward,
  BonusDelivery,
}) {
  /**
   * Stores a month, all its awards and the deliveries each counts in one
   * transaction, once. A month
   * already finalized is returned unchanged, so a repeat or restart never
   * finalizes twice. When a concurrent run without the caller's lock stored
   * it first, the unique month refuses this insert and the stored month is
   * returned instead.
   */
  async finalizeMonth(finalization: MonthFinalization) {
    try {
      return await this.storeMonthOnce(finalization)
    } catch (error) {
      const [stored] = await this.listBonusMonths(
        { month: finalization.month },
        { take: 1 },
      )
      if (stored)
        return { outcome: "already_finalized" as const, month: stored }
      throw error
    }
  }

  @InjectManager()
  @InjectTransactionManager()
  protected async storeMonthOnce(
    finalization: MonthFinalization,
    @MedusaContext() context?: Context,
  ) {
    const [existing] = await this.listBonusMonths(
      { month: finalization.month },
      { take: 1 },
      context,
    )
    if (existing)
      return { outcome: "already_finalized" as const, month: existing }
    const { awards, ...month } = finalization
    const created = await super.createBonusMonths(
      {
        ...month,
        status: "finalized",
        finalized_at: new Date(),
        commission: exact(month.commission),
        reversals: exact(month.reversals),
        compensation: exact(month.compensation),
        carried_loss_in: exact(month.carried_loss_in),
        balance: exact(month.balance),
        pool: exactOrNull(month.pool),
        all_points: exact(month.all_points),
        dkk_per_point: exactOrNull(month.dkk_per_point),
        total_awarded: exact(month.total_awarded),
        retained_remainder: exact(month.retained_remainder),
        carried_loss_out: exact(month.carried_loss_out),
        evidence_warning: month.evidence_warning,
      },
      context,
    )
    if (awards.length)
      await super.createBonusAwards(
        awards.map(({ agent_id, points, amount, deliveries }) => ({
          month: month.month,
          agent_id,
          points: exact(points),
          delivery_count: deliveries.length,
          amount: exact(amount),
        })),
        context,
      )
    const deliveries = awards.flatMap(({ agent_id, deliveries }) =>
      deliveries.map((delivery) => ({
        ...delivery,
        month: month.month,
        agent_id,
        food_value: exact(delivery.food_value),
        points: exact(delivery.points),
      })),
    )
    if (deliveries.length)
      await super.createBonusDeliveries(deliveries, context)
    return { outcome: "finalized" as const, month: created }
  }

  // Finalized records have no other write path (spec #53 §4).
  createBonusMonths =
    refuse as unknown as AgentBonusModuleService["createBonusMonths"]
  updateBonusMonths =
    refuse as unknown as AgentBonusModuleService["updateBonusMonths"]
  deleteBonusMonths =
    refuse as unknown as AgentBonusModuleService["deleteBonusMonths"]
  softDeleteBonusMonths =
    refuse as unknown as AgentBonusModuleService["softDeleteBonusMonths"]
  restoreBonusMonths =
    refuse as unknown as AgentBonusModuleService["restoreBonusMonths"]
  createBonusAwards =
    refuse as unknown as AgentBonusModuleService["createBonusAwards"]
  updateBonusAwards =
    refuse as unknown as AgentBonusModuleService["updateBonusAwards"]
  deleteBonusAwards =
    refuse as unknown as AgentBonusModuleService["deleteBonusAwards"]
  softDeleteBonusAwards =
    refuse as unknown as AgentBonusModuleService["softDeleteBonusAwards"]
  restoreBonusAwards =
    refuse as unknown as AgentBonusModuleService["restoreBonusAwards"]
  createBonusDeliveries =
    refuse as unknown as AgentBonusModuleService["createBonusDeliveries"]
  updateBonusDeliveries =
    refuse as unknown as AgentBonusModuleService["updateBonusDeliveries"]
  deleteBonusDeliveries =
    refuse as unknown as AgentBonusModuleService["deleteBonusDeliveries"]
  softDeleteBonusDeliveries =
    refuse as unknown as AgentBonusModuleService["softDeleteBonusDeliveries"]
  restoreBonusDeliveries =
    refuse as unknown as AgentBonusModuleService["restoreBonusDeliveries"]
}

export default AgentBonusModuleService
