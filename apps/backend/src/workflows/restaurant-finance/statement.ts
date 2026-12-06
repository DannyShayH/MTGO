import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"
import { retrieveAuthorizedStaffStep } from "../restaurant-staff/steps/retrieve-authorized-staff"
import { assertOwnRestaurantStep } from "../restaurant-staff/steps/own-restaurant"
import {
  copenhagenMonthOf,
  copenhagenMonthPeriod,
  isCalendarMonth,
} from "./calculation"
import { restaurantFinanceLock } from "./locks"
import {
  mtogoFundedFoodCredits,
  statementMonths,
  type Total,
} from "./statement-rules"
import {
  readLiveStatement,
  readLiveStatementSummaries,
  withAdjustedLaterClosures,
  type StatementReadInput,
  type StatementRestaurant,
} from "./statement-read"
import {
  statementSummary,
  type RestaurantStatementSummary,
} from "./earnings-rules"
export type { StatementReadInput } from "./statement-read"
import type { StatementSnapshot } from "../../types/restaurant-statement"
export type { StatementSnapshot } from "../../types/restaurant-statement"
type Page = { limit: number; offset: number }

/**
 * Guarded reads still waiting for the finance guard, by Restaurant, month and
 * page. A read leaves this map the moment it enters the guard.
 */
const waitingReads = new Map<string, Promise<StatementSnapshot>>()

/**
 * Reads never close or recognize. Ended months use their boundary cutoff even
 * before materialization. A closed statement is fixed (ADR-0023), so it is
 * served without waiting for the Restaurant's finance guard; only a month
 * still open to posting or closing is read under it (#235).
 *
 * The guard keeps a read consistent with posting, not with other reads. So
 * readers of the same page that are all still waiting for the guard share
 * one guarded read: it starts after every one of them asked, exactly as each
 * own read would have, but they no longer queue behind each other (#235).
 */
export async function readStatement(
  container: MedusaContainer,
  input: StatementReadInput,
): Promise<StatementSnapshot> {
  assertCalendarMonth(input.month)
  if (input.month !== copenhagenMonthOf(new Date())) {
    const closed = await readClosedStatement(container, input)
    if (closed) return closed
  }
  const key = [
    input.restaurant_id,
    input.month,
    input.limit,
    input.offset,
  ].join(":")
  let shared = waitingReads.get(key)
  if (!shared) {
    const lock = restaurantFinanceLock(input.restaurant_id)
    // Declared first, so the guarded job can compare against it whenever
    // the locking provider runs it.
    let read: Promise<StatementSnapshot> | undefined = undefined
    read = container
      .resolve(Modules.LOCKING)
      .execute(
        lock.key,
        () => {
          if (waitingReads.get(key) === read) waitingReads.delete(key)
          return readGuardedStatement(container, input)
        },
        { timeout: lock.timeout, expire: lock.ttl },
      )
      .finally(() => {
        // A read that never entered the guard (a timeout) stops collecting.
        if (waitingReads.get(key) === read) waitingReads.delete(key)
      })
    shared = read
    waitingReads.set(key, shared)
  }
  // Each caller gets its own copy, so no caller can change another's result.
  return structuredClone(await shared)
}

const assertCalendarMonth = (month: string) => {
  if (!isCalendarMonth(month))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "statement_month_invalid",
      "statement_month_invalid",
    )
}

/**
 * Each Restaurant's month as Earnings adds it up (#256), in the given order.
 * A closed month comes from the summary its closure stored, or, for a
 * closure stored before #256, from its snapshot. Every other Restaurant is
 * read live in one batch (#292) while holding each one's finance guard, as
 * its own statement read would, so posting and closing cannot interleave.
 */
export async function readStatementSummaries(
  container: MedusaContainer,
  restaurants: StatementRestaurant[],
  month: string,
): Promise<RestaurantStatementSummary[]> {
  assertCalendarMonth(month)
  const summaries =
    month < copenhagenMonthOf(new Date())
      ? await readClosedSummaries(
          container,
          restaurants.map(({ id }) => id),
          month,
        )
      : new Map<string, RestaurantStatementSummary>()
  const open = restaurants.filter(({ id }) => !summaries.has(id))
  const live = await underFinanceGuards(
    container,
    open.map(({ id }) => id),
    async () => {
      const now = new Date()
      if (month < copenhagenMonthOf(now)) {
        // A closure may have been stored while waiting for the guards.
        const closed = await readClosedSummaries(
          container,
          open.map(({ id }) => id),
          month,
        )
        const cutoff = copenhagenMonthPeriod(month).ends_at
        return [
          ...closed.values(),
          ...(await readLiveStatementSummaries(
            container,
            open.filter(({ id }) => !closed.has(id)),
            month,
            cutoff,
            cutoff,
          )),
        ]
      }
      return readLiveStatementSummaries(container, open, month, now)
    },
  )
  for (const summary of live) summaries.set(summary.restaurant.id, summary)
  return restaurants.map(({ id }) => summaries.get(id)!)
}

/**
 * Runs `job` holding the finance guard of every Restaurant named. The guards
 * are taken one at a time in id order, so two such reads never each hold a
 * guard the other waits for. Everything else takes one guard at a time.
 */
function underFinanceGuards<T>(
  container: MedusaContainer,
  restaurant_ids: string[],
  job: () => Promise<T>,
): Promise<T> {
  const ids = [...restaurant_ids].sort((a, b) => a.localeCompare(b))
  const guarded = (index: number): Promise<T> => {
    if (index === ids.length) return job()
    const lock = restaurantFinanceLock(ids[index])
    return container
      .resolve(Modules.LOCKING)
      .execute(lock.key, () => guarded(index + 1), {
        timeout: lock.timeout,
        expire: lock.ttl,
      })
  }
  return ids.length ? guarded(0) : job()
}

/**
 * The summaries of the Restaurants' closed statements of the month, as the
 * closure stored them (#256). A closure stored before that has none, and one
 * whose commission waits for processing may have waited for handovers that
 * finance has accounted for since: both are read from their snapshot, with
 * the handovers adjusted later as the statement shows them (#334), so
 * Earnings follows it. One read serves all of them.
 */
async function readClosedSummaries(
  container: MedusaContainer,
  restaurant_ids: string[],
  month: string,
) {
  const summaries = new Map<string, RestaurantStatementSummary>()
  if (!restaurant_ids.length) return summaries
  const finance = container.resolve<RestaurantFinanceModuleService>(
    RESTAURANT_FINANCE_MODULE,
  )
  const closures = await finance.listFinanceClosures(
    { month, restaurant_id: restaurant_ids },
    { select: ["restaurant_id", "summary"], take: null },
  )
  // What a source accounted for later can change: pending completeness, or
  // a total withheld as pending behind missing evidence elsewhere.
  const standsAsStored = (stored: unknown) => {
    const summary = stored as RestaurantStatementSummary | null
    if (!summary) return false
    const isPending = (total: { status: string; reason?: string }) =>
      total.status === "unavailable" && total.reason === "processing_pending"
    return (
      summary.completeness !== "processing_pending" &&
      !isPending(summary.totals.commission) &&
      !isPending(summary.mtogo_funded_food_credits)
    )
  }
  for (const { restaurant_id, summary } of closures)
    if (standsAsStored(summary))
      summaries.set(
        restaurant_id,
        summary as unknown as RestaurantStatementSummary,
      )
  const fromSnapshot = closures
    .filter(({ summary }) => !standsAsStored(summary))
    .map(({ restaurant_id }) => restaurant_id)
  if (!fromSnapshot.length) return summaries
  const stored = await finance.listFinanceClosures(
    { month, restaurant_id: fromSnapshot },
    { select: ["restaurant_id", "snapshot"], take: null },
  )
  const read = await closedStatementsOf(
    container,
    stored.map(({ snapshot }) => snapshot),
    { limit: 0, offset: 0 },
  )
  stored.forEach(({ restaurant_id }, index) =>
    summaries.set(
      restaurant_id,
      statementSummary(
        read[index].statement as Parameters<typeof statementSummary>[0],
      ),
    ),
  )
  return summaries
}

/** The month's fixed closed statement, one page of it, or null before closure. */
async function readClosedStatement(
  container: MedusaContainer,
  input: StatementReadInput,
): Promise<StatementSnapshot | null> {
  const [closure] = await container
    .resolve<RestaurantFinanceModuleService>(RESTAURANT_FINANCE_MODULE)
    .listFinanceClosures(
      { restaurant_id: input.restaurant_id, month: input.month },
      { take: 1 },
    )
  if (!closure) return null
  const [statement] = await closedStatementsOf(
    container,
    [closure.snapshot],
    input,
  )
  return statement
}

/**
 * One page of each closure's fixed snapshot, with the handovers it waited
 * for that finance has accounted for since adjusted later (#334).
 */
async function closedStatementsOf(
  container: MedusaContainer,
  stored: unknown[],
  page: Page,
): Promise<StatementSnapshot[]> {
  return (
    await withAdjustedLaterClosures(container, stored as StatementSnapshot[])
  ).map((snapshot) => pageOf(snapshot, page))
}

/** One page of a closure's snapshot. */
function pageOf(snapshot: StatementSnapshot, page: Page): StatementSnapshot {
  return {
    ...snapshot,
    statement: {
      ...snapshot.statement,
      // A closure stored before #256 holds every entry, so its MTOGO-funded
      // credits are derived from them by the same rule.
      mtogo_funded_food_credits:
        snapshot.statement.mtogo_funded_food_credits ??
        mtogoFundedFoodCredits(
          snapshot.statement.totals.food_credits as Total,
          snapshot.entries.map((entry) => ({
            food_credit: entry.amounts.food_credit,
            funded_by: entry.funded_by,
            is_adjustment: entry.original_month !== entry.posting_month,
          })),
        ),
    },
    entries: snapshot.entries.slice(page.offset, page.offset + page.limit),
    limit: page.limit,
    offset: page.offset,
  }
}

async function readGuardedStatement(
  container: MedusaContainer,
  input: StatementReadInput,
): Promise<StatementSnapshot> {
  const now = new Date()
  const [restaurant] = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listRestaurants(
      { id: input.restaurant_id },
      { take: 1, withDeleted: true },
    )
  if (
    !restaurant ||
    !statementMonths(restaurant.created_at, now).includes(input.month)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "statement_not_found",
      "statement_not_found",
    )
  if (input.month === copenhagenMonthOf(now))
    return readLiveStatement(container, input, now)
  const closed = await readClosedStatement(container, input)
  if (closed) return closed
  const cutoff = copenhagenMonthPeriod(input.month).ends_at
  return readLiveStatement(container, input, cutoff, cutoff)
}

/** Whole-month summaries use the same snapshot contract as the detail. */
export async function listStatements(
  container: MedusaContainer,
  input: { restaurant_id: string } & Page,
) {
  const now = new Date()
  const [restaurant] = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listRestaurants(
      { id: input.restaurant_id },
      { take: 1, withDeleted: true },
    )
  if (!restaurant)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "statement_not_found",
      "statement_not_found",
    )
  const months = statementMonths(restaurant.created_at, now)
  const statements: (Omit<
    StatementSnapshot["statement"],
    | "restaurant"
    | "period"
    | "service_fee_evidence"
    | "days"
    | "outcomes_without_entitlement"
    | "verified_at"
  > & {
    month: string
    timezone: string
    currency_code: string
    amounts_exclude_vat: boolean
  })[] = []
  for (const month of months.slice(input.offset, input.offset + input.limit)) {
    const { statement } = await readStatement(container, {
      restaurant_id: input.restaurant_id,
      month,
      limit: 0,
      offset: 0,
    })
    const {
      lifecycle,
      completeness,
      totals,
      mtogo_funded_food_credits,
      problems,
      adjusted_later,
      timezone,
      currency_code,
      amounts_exclude_vat,
    } = statement
    statements.push({
      month,
      lifecycle,
      completeness,
      totals,
      mtogo_funded_food_credits,
      problems,
      adjusted_later,
      timezone,
      currency_code,
      amounts_exclude_vat,
    })
  }
  return {
    restaurant: { id: restaurant.id, name: restaurant.name },
    statements,
    count: months.length,
    ...input,
    verified_at: now.toISOString(),
  }
}

const readStatementStep = createStep(
  "read-statement",
  async (input: StatementReadInput, { container }) =>
    new StepResponse(await readStatement(container, input)),
)

const listStatementsStep = createStep(
  "list-statements",
  async (input: { restaurant_id: string } & Page, { container }) =>
    new StepResponse(await listStatements(container, input)),
)

type PartnerInput = { staff_id: string; restaurant_id: string } & Page

/** Authorizes live staff of this very Restaurant, active or not (ADR-0017). */
const authorizeStaff = (input: PartnerInput) => {
  const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
  return assertOwnRestaurantStep(
    transform({ input, current }, ({ input, current }) => ({
      id: input.restaurant_id,
      staff_restaurant_id: current.restaurant.id,
    })),
  )
}

/** `GET /partner/restaurants/:id/statements/:month` (#227). */
export const retrievePartnerStatementWorkflow = createWorkflow(
  "retrieve-partner-statement",
  function (input: PartnerInput & { month: string }) {
    const authorized = authorizeStaff(input)
    return new WorkflowResponse(
      readStatementStep(
        // `authorized` only orders the read after authorization.
        transform({ input, authorized }, ({ input }) => ({
          restaurant_id: input.restaurant_id,
          month: input.month,
          limit: input.limit,
          offset: input.offset,
        })),
      ),
    )
  },
)

/** `GET /partner/restaurants/:id/statements` (#227). */
export const listPartnerStatementsWorkflow = createWorkflow(
  "list-partner-statements",
  function (input: PartnerInput) {
    const authorized = authorizeStaff(input)
    return new WorkflowResponse(
      listStatementsStep(
        transform({ input, authorized }, ({ input }) => ({
          restaurant_id: input.restaurant_id,
          limit: input.limit,
          offset: input.offset,
        })),
      ),
    )
  },
)

/** Operator routes have Medusa's default authenticated user boundary. */
export const retrieveAdminStatementWorkflow = createWorkflow(
  "retrieve-admin-statement",
  function (input: StatementReadInput) {
    return new WorkflowResponse(readStatementStep(input))
  },
)
export const listAdminStatementsWorkflow = createWorkflow(
  "list-admin-statements",
  function (input: { restaurant_id: string } & Page) {
    return new WorkflowResponse(listStatementsStep(input))
  },
)
