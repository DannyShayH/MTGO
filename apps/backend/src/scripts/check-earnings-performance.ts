/**
 * Measure Earnings and the busiest Restaurant's statements using the same
 * workflow reads as the HTTP routes. Run from apps/backend:
 *
 *   npx medusa exec ./src/scripts/check-earnings-performance.ts
 *
 * Query counts include other activity on this process's database connection;
 * run without background jobs for comparable measurements. The two Earnings
 * reads are also measured together, as on the Admin page.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { ORDER_OPERATION_MODULE } from "../modules/order-operation"
import type OrderOperationModuleService from "../modules/order-operation/service"
import { RESTAURANT_MODULE } from "../modules/restaurant"
import type RestaurantModuleService from "../modules/restaurant/service"
import { copenhagenMonthOf } from "../workflows/restaurant-finance/calculation"
import {
  listEarnings,
  readEarnings,
} from "../workflows/restaurant-finance/earnings"
import {
  listStatements,
  readStatement,
} from "../workflows/restaurant-finance/statement"
import {
  busiestRestaurant,
  measureQueries,
} from "./earnings-performance-measurement"

export default async function checkEarningsPerformance({
  container,
}: ExecArgs) {
  const restaurants = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listRestaurants({}, { select: ["id"], withDeleted: true, take: null })
  if (!restaurants.length)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "No Restaurants found")

  const operations = await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .listOrderOperations({}, { select: ["restaurant_id"], take: null })
  const busiest = busiestRestaurant(restaurants, operations)!
  const month = copenhagenMonthOf(new Date())
  const connection = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const measure = async (read: string, run: () => Promise<unknown>) => {
    return measureQueries(connection, read, run)
  }
  const trend = () => listEarnings(container, { limit: 12, offset: 0 })
  const earnings = () =>
    readEarnings(container, { month, limit: 50, offset: 0 })
  const timings: { read: string; ms: number; queries: number }[] = []
  timings.push(await measure("earnings trend", trend))
  timings.push(await measure("earnings month", earnings))
  timings.push(
    await measure("earnings page (both requests)", () =>
      Promise.all([trend(), earnings()]),
    ),
  )
  timings.push(
    await measure("partner statement list", () =>
      listStatements(container, {
        restaurant_id: busiest.id,
        limit: 12,
        offset: 0,
      }),
    ),
  )
  timings.push(
    await measure("partner statement month", () =>
      readStatement(container, {
        restaurant_id: busiest.id,
        month,
        limit: 50,
        offset: 0,
      }),
    ),
  )
  process.stdout.write(
    `${JSON.stringify({ month, restaurants: restaurants.length, busiest_restaurant_id: busiest.id, busiest_orders: busiest.orders, timings }, null, 2)}\n`,
  )
}
