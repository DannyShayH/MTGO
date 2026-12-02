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
