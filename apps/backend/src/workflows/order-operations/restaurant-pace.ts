import type { RestaurantPhaseStatistics } from "../../modules/order-operation/service"

/** The milestones that share one answer. */
const SHARED_MS = 5 * 60_000
/** How long an answer is kept. */
const KEPT_MS = 5 * 60_000

/** The order-operation service's statistics read. */
type StatisticsReader = {
  restaurantPhaseStatistics(
    restaurant_id: string,
    now: Date,
  ): Promise<RestaurantPhaseStatistics>
}

/**
 * A Restaurant's recent pace for the Arrival estimate (#308): its phase
 * statistics as of the five minutes that the estimated Order's latest
 * milestone falls in. Counting back from the milestone instead of from the
 * time of the read keeps an Order's window where it is until the next
 * milestone, however many Orders the Restaurant delivers meanwhile.
 *
 * Every open Order page rereads every two seconds, so each answer is kept
 * in this process for five minutes and shared by the Restaurant's Orders
 * whose milestones fall in the same five minutes. A failed read is not kept.
 */
export function createRestaurantPace() {
  const kept = new Map<
    string,
    { until: number; statistics: Promise<RestaurantPhaseStatistics> }
  >()

  return function paceOf(
    reader: StatisticsReader,
    restaurant_id: string,
    milestone: Date,
  ) {
    const before = Math.floor(milestone.getTime() / SHARED_MS) * SHARED_MS
    const key = `${restaurant_id}:${before}`
    const now = Date.now()
    const found = kept.get(key)
    if (found && now < found.until) return found.statistics

    // Only a miss pays for the sweep, so the map holds only recent answers.
    for (const [old, { until }] of kept) if (until <= now) kept.delete(old)
    const statistics = reader.restaurantPhaseStatistics(
      restaurant_id,
      new Date(before),
    )
    kept.set(key, { until: now + KEPT_MS, statistics })
    statistics.catch(() => {
      if (kept.get(key)?.statistics === statistics) kept.delete(key)
    })
    return statistics
  }
}

/**
 * The process's one memo. It is not kept per service: a container gives a
 * new service object each time it is resolved.
 */
export const restaurantPace = createRestaurantPace()
