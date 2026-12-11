import type { ArrivalEstimate } from "@dtc/i18n"

/** Monotonic time since the browser received the tracking read. */
export function elapsedSinceRead(receivedAt: number, now: number) {
  return Math.max(0, now - receivedAt)
}

/** Compare the window with the server clock advanced by monotonic elapsed time. */
export function shownEstimateIsLate(
  estimate: ArrivalEstimate | undefined,
  serverTime: string,
  elapsed: number,
) {
  if (!estimate || estimate.status === "unavailable") return false
  return (
    estimate.status === "late" ||
    Date.parse(serverTime) + Math.max(0, elapsed) > Date.parse(estimate.latest)
  )
}

/** The estimate to show now: as read, or late once its window has passed. */
export function shownEstimate(
  estimate: ArrivalEstimate | undefined,
  serverTime: string,
  elapsed: number,
): ArrivalEstimate | undefined {
  if (!estimate || estimate.status === "unavailable") return estimate
  return shownEstimateIsLate(estimate, serverTime, elapsed)
    ? { ...estimate, status: "late" }
    : estimate
}

/** The longest delay a browser timer holds; a longer one fires at once. */
const MAX_TIMER_MS = 2_147_483_647

/** Milliseconds until the estimate turns late, as a delay for `setTimeout`. */
export function lateCheckDelay(
  latest: string,
  serverTime: string,
  elapsed: number,
) {
  const remaining = Date.parse(latest) - Date.parse(serverTime) + 1 - elapsed
  return Math.max(0, Math.min(remaining, MAX_TIMER_MS))
}
