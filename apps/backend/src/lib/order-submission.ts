/**
 * The verdict on simultaneous Order submissions (#317; ADR-0014: submission
 * within five seconds with the mock payment provider answering at once).
 * Pure, so the Droplet check's reported verdict has tests.
 */
import { summarizeReads } from "./read-timing"

/** ADR-0014's submission target, in milliseconds. */
export const SUBMISSION_TARGET_MS = 5000

/** One timed `POST /store/carts/:id/complete`. */
export type Submission = {
  status: number
  ms: number
  /** The Order the response returned; null when it returned none. */
  order_id: string | null
  /** Payments on the returned Order's payment collection. */
  payments: number
}

/**
 * Durations, failures and duplicates of `submissions`. The target is met
 * only when every submission answered 200 within the target with its own
 * Order holding exactly one payment, and the store holds exactly one new
 * Order per submission (`orders_placed`, counted by the caller).
 */
export function judgeSubmissions(
  submissions: Submission[],
  {
    ordersPlaced,
    targetMs = SUBMISSION_TARGET_MS,
  }: { ordersPlaced: number; targetMs?: number },
) {
  const reads = summarizeReads(submissions, targetMs)
  const distinctOrders = new Set(
    submissions.flatMap(({ order_id }) => (order_id ? [order_id] : [])),
  ).size
  const hasOnePaymentEach = submissions.every(({ payments }) => payments === 1)
  // Every one, unrounded: summarizeReads' share is rounded for its report.
  const isEveryWithin =
    submissions.length > 0 &&
    submissions.every(({ status, ms }) => status === 200 && ms <= targetMs)
  return {
    submissions: reads.requests,
    failed: reads.failed,
    within_target: reads.within_target,
    p50_ms: reads.p50_ms,
    p95_ms: reads.p95_ms,
    max_ms: reads.max_ms,
    distinct_orders: distinctOrders,
    orders_placed: ordersPlaced,
    one_payment_each: hasOnePaymentEach,
    met:
      isEveryWithin &&
      hasOnePaymentEach &&
      distinctOrders === submissions.length &&
      ordersPlaced === submissions.length,
  }
}
