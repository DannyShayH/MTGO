import type { AgentBonus, AgentBonusDelivery } from "@lib/data/delivery-agent"

/**
 * One Bonus month as the page shows it (#289), provisional or final, so the
 * month step, the chart and the month card read every month the same way.
 */
export type BonusMonthView = {
  month: string
  isFinal: boolean
  /** Whether that month's funding gave a Bonus pool (so far). */
  hasPool: boolean
  /**
   * The estimate while provisional, the award once final, or none: no pool,
   * or no points yet. Never shown as DKK 0.00 when there is none.
   */
  amount: string | null
  deliveryCount: number
  /** Final months only: the stored points the award is based on. */
  points: string | null
  /** When the figures were calculated (provisional) or finalized. */
  at: string
  deliveries: AgentBonusDelivery[]
}

/** Every month the agent can look at, newest first. */
export function bonusMonths(bonus: AgentBonus): BonusMonthView[] {
  const provisional = [bonus, ...bonus.earlier_provisional].map(
    (month): BonusMonthView => ({
      month: month.month,
      isFinal: false,
      hasPool: month.pool === "funded",
      amount: month.estimate?.amount ?? null,
      deliveryCount:
        month.estimate?.delivery_count ??
        month.deliveries.filter(({ calculation }) => calculation).length,
      points: null,
      at: month.calculated_at,
      deliveries: month.deliveries,
    }),
  )
  const finalized = bonus.finalized.map((month): BonusMonthView => ({
    month: month.month,
    isFinal: true,
    hasPool: month.pool === "funded",
    amount: month.pool === "funded" ? month.award.amount : null,
    deliveryCount: month.award.delivery_count,
    points: month.award.points,
    at: month.finalized_at,
    deliveries: month.deliveries,
  }))
  return [...provisional, ...finalized].sort((a, b) =>
    b.month.localeCompare(a.month),
  )
}

const firstValue = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value

/**
 * The month `?month=` asks for, or the current month when the agent has no
 * such month, with the agent's months before and after it.
 */
export function selectBonusMonth(
  months: BonusMonthView[],
  requested: string | string[] | undefined,
) {
  const wanted = firstValue(requested)
  const index = Math.max(
    0,
    months.findIndex(({ month }) => month === wanted),
  )
  return {
    shown: months[index],
    /** The older month, or none at the agent's first. */
    previous: months[index + 1]?.month ?? null,
    /** The newer month, or none at the current month. */
    next: index > 0 ? months[index - 1].month : null,
  }
}

export const DELIVERY_SORTS = ["newest", "points"] as const
export type DeliverySort = (typeof DELIVERY_SORTS)[number]

/** The deliveries' order from `?sort=`, newest first by default. */
export const parseDeliverySort = (
  value: string | string[] | undefined,
): DeliverySort => (firstValue(value) === "points" ? "points" : "newest")

/** A month's deliveries newest first, or most points first (none last). */
export function sortBonusDeliveries(
  deliveries: AgentBonusDelivery[],
  sort: DeliverySort,
) {
  const byNewest = (a: AgentBonusDelivery, b: AgentBonusDelivery) =>
    b.handover_at.localeCompare(a.handover_at)
  if (sort === "newest") return [...deliveries].sort(byNewest)
  // Points are only compared here; every figure shown stays the exact string.
  const points = (delivery: AgentBonusDelivery) =>
    delivery.calculation ? Number(delivery.calculation.points) : -Infinity
  return [...deliveries].sort((a, b) => points(b) - points(a) || byNewest(a, b))
}
