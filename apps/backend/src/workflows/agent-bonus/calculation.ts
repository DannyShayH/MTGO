import { MathBN } from "@medusajs/framework/utils"
import type { JournalEntryKind } from "../../modules/restaurant-finance/models/finance-journal-entry"
import {
  addCopenhagenMonths,
  copenhagenMidnight,
  copenhagenMonthOf,
  copenhagenParts,
} from "../shared/copenhagen-time"

/** Exact points from the purchased food value and recorded pickup (ADR-0010). */
export function calculateBonusPoints(
  foodValueIncludingVat: string,
  pickedUpAt: Date | string,
  agentRating: number | null,
) {
  // Early and late hours are Copenhagen wall-clock hours (Europe/Copenhagen).
  const hour = copenhagenParts(new Date(pickedUpAt)).hour
  const hasTimeBonus = hour < 9 || hour >= 21
  const hasRatingBonus = agentRating === 4 || agentRating === 5
  const foodValueExcludingVat = MathBN.div(foodValueIncludingVat, "1.25")
  let points = foodValueExcludingVat
  if (hasTimeBonus) points = MathBN.mult(points, "1.25")
  if (hasRatingBonus) points = MathBN.mult(points, "1.10")
  // The API's field names (snake_case JSON).
  return {
    food_value: foodValueExcludingVat.toString(),
    time_bonus: hasTimeBonus,
    rating_bonus: hasRatingBonus,
    points: points.toString(),
  }
}

/** One delivery's food value, multiplier flags and points, as agents see them. */
export type BonusCalculation = ReturnType<typeof calculateBonusPoints>

/** The bonus share of a positive funding balance (ADR-0010). */
const POOL_RATE = "0.2"

/**
 * The journal facts funding reads (spec #53 §3), with the stored field
 * names of #52's `finance_journal_entry`.
 */
export type FundingEntry = {
  kind: JournalEntryKind
  /** Exact decimal strings in statement direction. */
  commission: string
  food_credit: string
  funded_by: "customer" | "mtogo"
}

/**
 * A month's funding balance, Bonus pool and Carried loss out (spec #53 §3):
 * the balance is the month's facts less the Carried loss in. Commission counts
 * as booked; a refund reaches funding only through the negative commission
 * that reverses it, and only MTOGO-funded food credits are compensation.
 * Service-fee entries and Customer-funded credits are never read. A zero or
 * negative balance gives no pool.
 */
export function calculateBonusFunding(
  entries: FundingEntry[],
  carriedLossIn = "0",
) {
  let commission = MathBN.convert(0)
  let reversals = MathBN.convert(0)
  let compensation = MathBN.convert(0)
  for (const entry of entries) {
    if (entry.kind === "service_fee_difference") continue
    if (MathBN.gt(entry.commission, 0))
      commission = MathBN.add(commission, entry.commission)
    else reversals = MathBN.sub(reversals, entry.commission)
    if (entry.funded_by === "mtogo")
      compensation = MathBN.add(compensation, entry.food_credit)
  }
  const balance = MathBN.sub(
    MathBN.sub(MathBN.sub(commission, reversals), compensation),
    carriedLossIn,
  )
  return {
    commission: commission.toString(),
    reversals: reversals.toString(),
    compensation: compensation.toString(),
    carried_loss_in: MathBN.convert(carriedLossIn).toString(),
    balance: balance.toString(),
    pool: MathBN.gt(balance, 0)
      ? MathBN.mult(balance, POOL_RATE).toString()
      : null,
    // A negative balance is the next month's Carried loss; a zero or
    // positive one carries nothing (spec #53 §3).
    carried_loss_out: MathBN.lt(balance, 0)
      ? MathBN.mult(balance, -1).toString()
      : "0",
  }
}

/** The total of some exact points. */
export const sumPoints = (points: string[]) =>
  points
    .reduce((sum, value) => MathBN.add(sum, value), MathBN.convert(0))
    .toString()

/** Rounds a non-negative amount down to DKK 0.01, never paying more. */
const roundDown = (value: ReturnType<typeof MathBN.convert>) =>
  // bignumber.js ROUND_DOWN (1) truncates towards zero.
  value.decimalPlaces(2, 1).toString()

/**
 * The amount for some points at the exact pool per point (spec #53 §3),
 * rounded down to DKK 0.01: one agent's share or one delivery's
 * explanation. MTOGO retains what rounding leaves of the pool. No pool, or
 * no points to share, gives no amount.
 */
export function calculateBonusAmount(
  pool: string | null,
  allPoints: string,
  points: string,
) {
  if (pool === null || !MathBN.gt(points, 0) || !MathBN.gt(allPoints, 0))
    return null
  return roundDown(MathBN.div(MathBN.mult(pool, points), allPoints))
}

/**
 * A finalized delivery's amount (spec #53 §3): its points at the month's
 * stored DKK per point, rounded down to DKK 0.01, so its explanation never
 * changes. The award is authoritative; these may add up to a few øre less.
 * A month without a pool stores no DKK per point and gives no amount.
 */
export function calculateFinalizedDeliveryAmount(
  dkkPerPoint: string | null,
  points: string,
) {
  if (dkkPerPoint === null || !MathBN.gt(points, 0)) return null
  return roundDown(MathBN.mult(dkkPerPoint, points))
}

/** One delivered Order's points, as finalization shares them (spec #53 §2). */
export type ScoredDelivery = {
  agent_id: string
  /** Exact points from `calculateBonusPoints`. */
  points: string
  /**
   * Whether the delivered Order was fully refunded before finalization: it
   * then earns no points. Nothing refunds a delivered Order yet (#49, #52),
   * so this is a calculation rule until they do.
   */
  fully_refunded: boolean
}

/**
 * A month's Bonus awards (spec #53 §3): each agent with points gets the pool
 * times their points divided by all points, rounded down to DKK 0.01, even
 * when that is DKK 0.00 or there is no pool. MTOGO retains the remainder.
 * The exact DKK per point is kept so per-delivery explanations never change.
 */
export function calculateBonusAwards<Delivery extends ScoredDelivery>(
  pool: string | null,
  deliveries: Delivery[],
) {
  const byAgent = new Map<string, Delivery[]>()
  for (const delivery of deliveries) {
    if (delivery.fully_refunded) continue
    byAgent.set(delivery.agent_id, [
      ...(byAgent.get(delivery.agent_id) ?? []),
      delivery,
    ])
  }
  // Each award keeps the deliveries it counts, so its count and their
  // stored explanation never differ.
  const agents = [...byAgent].map(([agent_id, counted]) => ({
    agent_id,
    points: sumPoints(counted.map(({ points }) => points)),
    delivery_count: counted.length,
    deliveries: counted,
  }))
  const allPoints = sumPoints(agents.map(({ points }) => points))
  const awards = agents.map((agent) => ({
    ...agent,
    amount: calculateBonusAmount(pool, allPoints, agent.points) ?? "0",
  }))
  const totalAwarded = awards
    .reduce((sum, { amount }) => MathBN.add(sum, amount), MathBN.convert(0))
    .toString()
  return {
    all_points: allPoints,
    dkk_per_point:
      pool !== null && MathBN.gt(allPoints, 0)
        ? MathBN.div(pool, allPoints).toString()
        : null,
    total_awarded: totalAwarded,
    retained_remainder: MathBN.sub(pool ?? "0", totalAwarded).toString(),
    awards,
  }
}

/** The day of the month from whose Copenhagen midnight the previous month finalizes. */
const FINALIZATION_DAY = 8

/** The calendar month `months` after a `YYYY-MM` month, or before it. */
const shiftMonth = (month: string, months: number) =>
  addCopenhagenMonths(`${month}-01`, months).slice(0, 7)

/** The calendar month before a `YYYY-MM` month. */
export const previousMonth = (month: string) => shiftMonth(month, -1)

/** The calendar month after a `YYYY-MM` month. */
export const nextMonth = (month: string) => shiftMonth(month, 1)

/** The `YYYY-MM` months from `first` to `last`, oldest first. */
export function monthsFrom(first: string, last: string) {
  const months: string[] = []
  for (let month = first; month <= last; month = shiftMonth(month, 1))
    months.push(month)
  return months
}

/**
 * The latest month whose finalization is due at `now` (spec #53 §4): the
 * previous Copenhagen month from 00:00 Copenhagen time on the 8th
 * (Europe/Copenhagen), else the month before it. Every month up to it is
 * due, so a missed day is caught up on the next run.
 */
export function latestMonthDueForFinalization(now: Date) {
  const { year, month } = copenhagenParts(now)
  const previous = previousMonth(copenhagenMonthOf(now))
  return now < copenhagenMidnight(year, month, FINALIZATION_DAY)
    ? previousMonth(previous)
    : previous
}
