/**
 * Times the Earnings reads (#315; ADR-0014, product acceptance: "95% of
 * ordinary requests within two seconds") under twenty simultaneous
 * journeys over HTTP, the way the other reporting reads are measured
 * (check-operations-performance.ts, check-statement-population.ts). Run
 * from apps/backend with the backend running (MEDUSA_BACKEND_URL, default
 * http://localhost:9000):
 *
 *   npx medusa exec ./src/scripts/check-earnings-performance.ts
 *
 * Each journey opens the Earnings page as an operator: `GET /admin/earnings`
 * and `GET /admin/earnings/{current month}` at the same time, then
 * `GET /admin/earnings/{previous month}`, in EARNINGS_PERFORMANCE_ROUNDS
 * rounds (5) of twenty simultaneous journeys, after one unmeasured warm-up
 * journey. It reports how many requests completed within two seconds
 * against the 95% target and exits non-zero below it.
 *
 * It also reconciles (#292): for the current and the previous month, every
 * Restaurant's Earnings row must be exactly the summary of its own
 * statement read, and the script fails naming any Restaurant that differs.
 *
 * Requests are signed with a short-lived operator token made with the
 * backend's JWT secret, so no password is needed. It prints one JSON report
 * on stdout.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  measurementEnvironment,
  summarizeReads,
  type TimedRead,
} from "../lib/read-timing"
import { RESTAURANT_MODULE } from "../modules/restaurant"
import type RestaurantModuleService from "../modules/restaurant/service"
import { copenhagenMonthOf } from "../workflows/restaurant-finance/calculation"
import { statementSummary } from "../workflows/restaurant-finance/earnings-rules"
import { readEarnings } from "../workflows/restaurant-finance/earnings"
import { readStatement } from "../workflows/restaurant-finance/statement"
import { earningsMismatches } from "./earnings-performance-measurement"

const JOURNEYS = 20
const TARGET_MS = 2000

type Read = "trend" | "current month" | "previous month"
type Timed = TimedRead & { read: Read }

/**
 * What a failed read answered (#328): Medusa's error type and message, or
 * the start of a body that is not one. A 500 hides its cause behind
 * `unknown_error`, so the backend log names it.
 */
function describeFailure(body: string) {
  try {
    const { type, message } = JSON.parse(body) as {
      type?: string
      message?: string
    }
    if (type || message) return [type, message].filter(Boolean).join(": ")
  } catch {
    // Not JSON: a proxy or a crashed process answered.
  }
  return body.slice(0, 120) || "empty body"
}

export default async function checkEarningsPerformance({
  container,
}: ExecArgs) {
  const base = process.env.MEDUSA_BACKEND_URL ?? "http://localhost:9000"
  const rounds = Number(process.env.EARNINGS_PERFORMANCE_ROUNDS ?? 5)
  const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  const secret = config.projectConfig.http.jwtSecret!
  const restaurantModule =
    container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const restaurants = await restaurantModule.listRestaurants(
    {},
    { select: ["id"], withDeleted: true, take: null },
  )
  if (!restaurants.length)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "No Restaurants found")
  const [operator] = await container
    .resolve(Modules.USER)
    .listUsers({}, { take: 1, order: { created_at: "ASC" } })
  if (!operator)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "No operator found")
  const admin = `Bearer ${generateJwtToken(
    {
      actor_id: operator.id,
      actor_type: "user",
      auth_identity_id: "earnings-performance",
    },
    { secret, expiresIn: "1h" },
  )}`

  const month = copenhagenMonthOf(new Date())
  const [year, number] = month.split("-").map(Number)
  const previous = copenhagenMonthOf(new Date(Date.UTC(year, number - 2, 15)))

  const step = async (read: Read, url: string, timed: Timed[]) => {
    const start = performance.now()
    const response = await fetch(url, { headers: { authorization: admin } })
    const body = await response.text()
    timed.push({
      read,
      status: response.status,
      ms: performance.now() - start,
      ...(response.ok ? {} : { error: describeFailure(body) }),
    })
  }
  const journey = async () => {
    const timed: Timed[] = []
    await Promise.all([
      step("trend", `${base}/admin/earnings`, timed),
      step("current month", `${base}/admin/earnings/${month}`, timed),
    ])
    await step("previous month", `${base}/admin/earnings/${previous}`, timed)
    return timed
  }
  await journey()
  const timings: Timed[] = []
  for (let round = 0; round < rounds; round++)
    timings.push(
      ...(
        await Promise.all(Array.from({ length: JOURNEYS }, () => journey()))
      ).flat(),
    )
  const reads: Read[] = ["trend", "current month", "previous month"]
  const overall = summarizeReads(timings, TARGET_MS)

  const reconciliation: {
    month: string
    restaurants: number
    mismatches: string[]
  }[] = []
  for (const reconciled of [month, previous]) {
    const earnings = await readEarnings(container, {
      month: reconciled,
      limit: restaurants.length,
      offset: 0,
    }).catch((error: unknown) => {
      // A month before the first Restaurant has no earnings.
      if (
        MedusaError.isMedusaError(error) &&
        error.type === MedusaError.Types.NOT_FOUND
      )
        return null
      throw error
    })
    if (!earnings) continue
    const statements: ReturnType<typeof statementSummary>[] = []
    for (const { restaurant } of earnings.restaurants) {
      const { statement } = await readStatement(container, {
        restaurant_id: restaurant.id,
        month: reconciled,
        limit: 0,
        offset: 0,
      })
      statements.push(
        statementSummary(statement as Parameters<typeof statementSummary>[0]),
      )
    }
    reconciliation.push({
      month: reconciled,
      restaurants: earnings.count,
      mismatches: earningsMismatches(earnings.restaurants, statements),
    })
  }
  const orderModule = container.resolve(Modules.ORDER)
  const report = {
    population: {
      restaurants: restaurants.length,
      orders: (await orderModule.listAndCountOrders({}, { take: 1 }))[1],
    },
    timing: {
      workload: `${JOURNEYS} simultaneous journeys x ${rounds} rounds, 3 reads each (trend; current month; previous month), after one unmeasured warm-up journey`,
      target: "95% within 2000 ms",
      met: overall.met,
      overall,
      by_read: Object.fromEntries(
        reads.map((read) => [
          read,
          summarizeReads(
            timings.filter((row) => row.read === read),
            TARGET_MS,
          ),
        ]),
      ),
    },
    reconciliation,
    environment: {
      measured_at: new Date().toISOString(),
      ...measurementEnvironment(base),
    },
  }
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  const mismatched = reconciliation.flatMap(({ month, mismatches }) =>
    mismatches.map((id) => `${month} ${id}`),
  )
  if (mismatched.length)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Earnings differ from the statements: ${mismatched.join(", ")}`,
    )
  if (!overall.met)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Only ${overall.within_target} of Earnings reads were within ${TARGET_MS} ms (target 95%)`,
    )
}
