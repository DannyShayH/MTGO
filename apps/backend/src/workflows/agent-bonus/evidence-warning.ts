import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type { BonusEvidenceWarning } from "../../modules/agent-bonus/service"
import {
  BASIS_PROBLEM_CODES,
  type FinanceProblemCode,
} from "../../modules/restaurant-finance/models/finance-problem"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"
import { unaccountedHandovers } from "../restaurant-finance/pending-handovers"

/** A #52 finance problem, or a handover finance had not yet accounted for. */
type BonusEvidenceProblemCode = FinanceProblemCode | "recognition_pending"

/**
 * The #52 evidence of a month that was incomplete at its cut-off (spec #53
 * §4, Q16), or none. It names the unresolved finance problems of the month's
 * sources by code, as the Restaurant statements do: a problem whose source
 * was recognized before the cut-off no longer stands, except a conflict, and
 * a generic `missing_financial_basis` is not counted again once a specific
 * code names the missing fact. A delivered Order of the month that finance
 * had not yet accounted for is `recognition_pending`. The month finalizes
 * all the same; facts recorded later count in the next month not yet
 * finalized.
 */
export async function readBonusEvidenceWarning(
  container: MedusaContainer,
  month: string,
  cutOffAt: Date,
  deliveredOrderIds: string[],
): Promise<BonusEvidenceWarning | null> {
  const finance = container.resolve<RestaurantFinanceModuleService>(
    RESTAURANT_FINANCE_MODULE,
  )
  const [recordedProblems, unaccounted] = await Promise.all([
    finance.listFinanceProblems(
      { original_month: month, detected_at: { $lt: cutOffAt } },
      { select: ["code", "source_kind", "source_id"], take: null },
    ),
    unaccountedHandovers(container, deliveredOrderIds, cutOffAt),
  ])
  const sourceKey = ({
    source_kind,
    source_id,
  }: {
    source_kind: string
    source_id: string
  }) => `${source_kind}:${source_id}`
  const receipts = recordedProblems.length
    ? await finance.listFinanceReceipts(
        {
          source_id: [
            ...new Set(recordedProblems.map(({ source_id }) => source_id)),
          ],
          posted_at: { $lt: cutOffAt },
        },
        { select: ["source_kind", "source_id"], take: null },
      )
    : []
  const recognized = new Set(receipts.map(sourceKey))
  const namedSpecifically = new Set(
    recordedProblems
      .filter(
        ({ code }) =>
          code !== "missing_financial_basis" &&
          BASIS_PROBLEM_CODES.includes(code),
      )
      .map(sourceKey),
  )
  const counts = new Map<BonusEvidenceProblemCode, number>()
  for (const problem of recordedProblems) {
    const isStanding =
      problem.code === "conflicting_recognition" ||
      !recognized.has(sourceKey(problem))
    const isSuperseded =
      problem.code === "missing_financial_basis" &&
      namedSpecifically.has(sourceKey(problem))
    if (isStanding && !isSuperseded)
      counts.set(problem.code, (counts.get(problem.code) ?? 0) + 1)
  }
  if (unaccounted.length) counts.set("recognition_pending", unaccounted.length)
  if (!counts.size) return null
  return {
    problems: [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([code, count]) => ({ code, count })),
  }
}
