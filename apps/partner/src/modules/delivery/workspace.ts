import type {
  AvailableDelivery,
  CurrentDelivery,
} from "@lib/data/delivery-agent"

/** `null` without a current delivery, `undefined` when the read failed. */
type Current<Fact extends keyof CurrentDelivery> =
  Pick<CurrentDelivery, Fact> | null | undefined
/** `undefined` when the read failed. */
type Available<Fact extends keyof AvailableDelivery> =
  Pick<AvailableDelivery, Fact>[] | undefined

/** The page in the address, or the first when it names none that can exist. */
export function pageNumber(value: string | undefined) {
  const page = Number(value ?? "1")
  return Number.isSafeInteger(page) && page > 0 ? page : 1
}

/**
 * Pickups the agent may measure their distance to (#191): the current
 * delivery until its food is collected, and the listed work.
 */
export const measuredOrderIds = (
  current: Current<"order_id" | "picked_up_at">,
  available: Available<"order_id">,
) => [
  ...(current && !current.picked_up_at ? [current.order_id] : []),
  ...(available ?? []).map(({ order_id }) => order_id),
]

/**
 * Credit the provider wherever its distances can show: trip distances, or
 * pickup distances once the agent shares their location. Listed work always
 * has a pickup to measure.
 */
export const showsDistances = (
  current: Current<"order_id" | "picked_up_at" | "trip_distance_km">,
  available: Available<"order_id">,
) =>
  measuredOrderIds(current, available).length > 0 ||
  (current?.trip_distance_km ?? null) !== null

/**
 * Above listed work: how to claim, or that the current delivery comes first.
 * Nothing while the current delivery is unknown, so claims are never guessed.
 */
export function claimNotice(
  current: Current<"order_id">,
  availableCount: number,
): "hint" | "busy" | null {
  if (availableCount === 0 || current === undefined) return null
  return current === null ? "hint" : "busy"
}
