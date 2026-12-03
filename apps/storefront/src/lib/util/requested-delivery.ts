/**
 * Which time the delivery-details step selects, and which reviewed time has
 * gone stale (#301). A reviewed time that is no longer offered, for example
 * after placement refused it, is not selected again: the step falls back to
 * as soon as possible and names the stale time, so the Customer chooses anew.
 */
export function requestedDeliveryChoice(
  reviewed: string | null | undefined,
  offered: { at: string }[],
): { selected: string; stale: string | null } {
  if (!reviewed) return { selected: "", stale: null }
  return offered.some((time) => time.at === reviewed)
    ? { selected: reviewed, stale: null }
    : { selected: "", stale: reviewed }
}
