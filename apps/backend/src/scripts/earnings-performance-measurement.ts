import type { RestaurantStatementSummary } from "../workflows/restaurant-finance/earnings-rules"
import type { Total } from "../workflows/restaurant-finance/statement-rules"

export function busiestRestaurant(
  restaurants: { id: string }[],
  operations: { restaurant_id: string }[],
) {
  if (!restaurants.length) return undefined
  const counts = new Map<string, number>()
  for (const { restaurant_id } of operations)
    counts.set(restaurant_id, (counts.get(restaurant_id) ?? 0) + 1)
  const restaurant = restaurants.reduce(
    (a, b) => ((counts.get(b.id) ?? 0) > (counts.get(a.id) ?? 0) ? b : a),
    restaurants[0],
  )
  return { id: restaurant.id, orders: counts.get(restaurant.id) ?? 0 }
}

type QueryEvents = {
  on(event: "query", listener: () => void): unknown
  removeListener(event: "query", listener: () => void): unknown
}

export async function measureQueries(
  connection: QueryEvents,
  read: string,
  run: () => Promise<unknown>,
) {
  let queries = 0
  const count = () => {
    queries++
  }
  connection.on("query", count)
  const start = performance.now()
  try {
    await run()
    return { read, ms: Math.round(performance.now() - start), queries }
  } finally {
    connection.removeListener("query", count)
  }
}

type Summary = Pick<
  RestaurantStatementSummary,
  "restaurant" | "lifecycle" | "completeness" | "mtogo_funded_food_credits"
> & {
  totals: Pick<
    RestaurantStatementSummary["totals"],
    "commission" | "service_fee"
  >
}

/**
 * The Restaurants whose Earnings row is not exactly the summary of their own
 * statement (#292), or that only one side has, sorted by id.
 */
export function earningsMismatches(
  rows: (Omit<Summary, "mtogo_funded_food_credits"> & {
    totals: Summary["totals"] & { mtogo_funded_food_credits: Total }
  })[],
  statements: Summary[],
) {
  const summaryOf = (summary: Summary) =>
    JSON.stringify([
      summary.restaurant,
      summary.lifecycle,
      summary.completeness,
      summary.totals.commission,
      summary.totals.service_fee,
      summary.mtogo_funded_food_credits,
    ])
  const expected = new Map(
    statements.map((statement) => [
      statement.restaurant.id,
      summaryOf(statement),
    ]),
  )
  const actual = new Map(
    rows.map(({ totals, ...row }) => [
      row.restaurant.id,
      summaryOf({
        ...row,
        totals,
        mtogo_funded_food_credits: totals.mtogo_funded_food_credits,
      }),
    ]),
  )
  return [...new Set([...expected.keys(), ...actual.keys()])]
    .filter((id) => expected.get(id) !== actual.get(id))
    .sort((a, b) => a.localeCompare(b))
}
