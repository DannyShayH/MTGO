import type { FoodStep } from "@dtc/i18n"
import type { OrderProgress } from "@lib/data/orders"
import type { TrackingConnectionStatus } from "./connection"

/** The one state the Order page names: the food's, or the delivery's once it left. */
export type ShownOrderState =
  OrderProgress["state"] | "delivered" | "failed" | "picked_up"

/** A recorded end wins over the pickup, and a cancellation over everything. */
export function shownOrderState({
  state,
  delivery,
}: Pick<OrderProgress, "state" | "delivery">): ShownOrderState {
  if (state === "cancelled") return "cancelled"
  if (delivery?.outcome) return delivery.outcome
  return delivery?.picked_up_at ? "picked_up" : state
}

export type Freshness = "current" | "stale" | "refused"

export function progressFreshness(
  isRefused: boolean,
  failures: number,
): Freshness {
  if (isRefused) return "refused"
  return failures > 0 ? "stale" : "current"
}

/**
 * While the page updates live, a manual refresh would suggest it does not; it
 * returns once live updates stop or a read failed.
 */
export const canRefreshManually = ({
  connection,
  freshness,
  hasProgress,
}: {
  /** Null once the page no longer tracks the Order. */
  connection: TrackingConnectionStatus | null
  freshness: Freshness
  hasProgress: boolean
}) => connection !== "live" || freshness !== "current" || !hasProgress

const isAssignment = ({ key }: FoodStep) =>
  key === "assigned" || key === "finding_agent"

/** Finding a Delivery agent runs beside the food, so it is not a timeline step. */
export const splitAssignment = (steps: FoodStep[]) => ({
  assignment: steps.find(isAssignment),
  timeline: steps.filter((step) => !isAssignment(step)),
})

/**
 * Milliseconds from the read until feedback can no longer be submitted, or
 * null when there is no such moment ahead.
 */
export function feedbackClosesIn(
  feedback: OrderProgress["feedback_eligibility"],
  serverTime: string,
): number | null {
  if (!feedback?.can_submit || !feedback.closes_at) return null
  const remaining = Date.parse(feedback.closes_at) - Date.parse(serverTime)
  return remaining > 0 ? remaining : null
}
