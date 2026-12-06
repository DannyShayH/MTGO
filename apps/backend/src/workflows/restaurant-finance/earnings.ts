import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import {
  copenhagenMonthOf,
  FINANCE_TIMEZONE,
  isCalendarMonth,
} from "./calculation"
import { readStatementSummaries } from "./statement"
import { statementMonths } from "./statement-rules"
import {
  earningsOfMonth,
  restaurantPage,
  type EarningsSummary,
  type RestaurantPageQuery,
  type RestaurantStatementSummary,
} from "./earnings-rules"
import { shareInFlightReads } from "../shared/in-flight-reads"

/**
 * MTOGO's earnings across all Restaurants (#256), for operators only. Each
 * Restaurant's month comes from the statement's own rules: a closed month
 * from its closure, an open one from the batched live read that runs the
 * header rules of the statement page (#292), so the live current-month
 * service fee and closed snapshots are both honoured and nothing is
 * calculated twice.
 */

type Restaurant = { id: string; name: string; created_at: Date | string }

const earningsNotFound = () =>
  new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "earnings_not_found",
    "earnings_not_found",
  )

/** Every Restaurant ever registered: a removed one still earned its months. */
async function readRestaurants(container: MedusaContainer) {
  return (await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listRestaurants(
      {},
      {
        select: ["id", "name", "created_at"],
        order: { name: "ASC", id: "ASC" },
        withDeleted: true,
        take: null,
      },
    )) as Restaurant[]
}

/** From the first Restaurant's month to the current one, newest first. */
function earningsMonths(restaurants: Restaurant[], now: Date) {
  const first = restaurants.reduce<Date | string>(
    (earliest, { created_at }) =>
      new Date(created_at) < new Date(earliest) ? created_at : earliest,
    now,
  )
  return statementMonths(first, now)
}

const shareSummaries = shareInFlightReads<RestaurantStatementSummary[]>()

/**
 * Every Restaurant's statement summary for the month, in their order: closed
 * months from the summaries their closures stored, the rest in one batched
 * read (#292). Requests for the same month and Restaurants while one is still
 * running share it, so the page's trend and month read the current month once
 * and simultaneous visits do not queue for the finance guards (#328).
 */
async function readSummaries(
  container: MedusaContainer,
  restaurants: Restaurant[],
  month: string,
): Promise<RestaurantStatementSummary[]> {
  const ids = restaurants.map(({ id }) => id)
  const summaries = await shareSummaries(
    // The database read, not a module service: a request resolves its own
    // service object, so keyed by it no two requests ever shared (#328).
    container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
    JSON.stringify([month, [...ids].sort((a, b) => a.localeCompare(b))]),
    () => readStatementSummaries(container, restaurants, month),
  )
  const summaryOf = new Map(
    summaries.map((summary) => [summary.restaurant.id, summary]),
  )
  return ids.map((id) => summaryOf.get(id)!)
}

async function readMonth(
  container: MedusaContainer,
  restaurants: Restaurant[],
  month: string,
  now: Date,
) {
  const existing = restaurants.filter(
    ({ created_at }) => copenhagenMonthOf(created_at) <= month,
  )
  return earningsOfMonth(
    month,
    month === copenhagenMonthOf(now) ? "provisional" : "closed",
    await readSummaries(container, existing, month),
  )
}

const contract = (now: Date) => ({
  timezone: FINANCE_TIMEZONE,
  currency_code: "dkk",
  amounts_exclude_vat: true,
  verified_at: now.toISOString(),
})

/** One month's summary with its per-Restaurant breakdown. */
export async function readEarnings(
  container: MedusaContainer,
  input: { month: string } & RestaurantPageQuery,
) {
  if (!isCalendarMonth(input.month))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "earnings_month_invalid",
      "earnings_month_invalid",
    )
  const now = new Date()
  const restaurants = await readRestaurants(container)
  if (!earningsMonths(restaurants, now).includes(input.month))
    throw earningsNotFound()
  const { summary, restaurants: rows } = await readMonth(
    container,
    restaurants,
    input.month,
    now,
  )
  // The summary always covers every Restaurant; the query pages the rows.
  const page = restaurantPage(rows, input)
  return {
    earnings: summary,
    restaurants: page.restaurants,
    count: page.count,
    limit: input.limit,
    offset: input.offset,
    ...contract(now),
  }
}

/** The month list with each month's totals, newest first, for the trend. */
export async function listEarnings(
  container: MedusaContainer,
  input: { limit: number; offset: number },
) {
  const now = new Date()
  const restaurants = await readRestaurants(container)
  const months = earningsMonths(restaurants, now)
  const page = months.slice(input.offset, input.offset + input.limit)
  const summaries: EarningsSummary[] = []
  // One month at a time: each reads every Restaurant's statement.
  for (const month of page)
    summaries.push(
      (await readMonth(container, restaurants, month, now)).summary,
    )
  return {
    months: summaries,
    count: months.length,
    limit: input.limit,
    offset: input.offset,
    ...contract(now),
  }
}

const readEarningsStep = createStep(
  "read-earnings",
  async (input: { month: string } & RestaurantPageQuery, { container }) =>
    new StepResponse(await readEarnings(container, input)),
)

const listEarningsStep = createStep(
  "list-earnings",
  async (input: { limit: number; offset: number }, { container }) =>
    new StepResponse(await listEarnings(container, input)),
)

/** `GET /admin/earnings/:month`: Medusa's authenticated operator boundary. */
export const retrieveAdminEarningsWorkflow = createWorkflow(
  "retrieve-admin-earnings",
  function (input: { month: string } & RestaurantPageQuery) {
    return new WorkflowResponse(readEarningsStep(input))
  },
)

/** `GET /admin/earnings`: the months with their totals, for the trend. */
export const listAdminEarningsWorkflow = createWorkflow(
  "list-admin-earnings",
  function (input: { limit: number; offset: number }) {
    return new WorkflowResponse(listEarningsStep(input))
  },
)
