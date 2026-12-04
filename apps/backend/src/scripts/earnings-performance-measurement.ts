import type { RestaurantStatementSummary } from "../workflows/restaurant-finance/earnings-rules"
import type { Total } from "../workflows/restaurant-finance/statement-rules"

type QueryEvents = {
  on(event: "query", listener: () => void): unknown
  removeListener(event: "query", listener: () => void): unknown
}

export async function measureQueries(
  connection: QueryEvents,
  read: string,
  run: () => Promise<unknown>,
  isOwn: () => boolean = () => true,
) {
  let queries = 0
  const count = () => {
    if (isOwn()) queries++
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
