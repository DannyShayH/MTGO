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
