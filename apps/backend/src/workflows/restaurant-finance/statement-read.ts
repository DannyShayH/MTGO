import {
  ContainerRegistrationKeys,
  MedusaError,
  MathBN,
} from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { DELIVERY_MODULE } from "../../modules/delivery"
import type DeliveryModuleService from "../../modules/delivery/service"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"
import {
  copenhagenMonthOf,
  copenhagenMonthPeriod,
  exactAmount,
  FINANCE_TIMEZONE,
  isCalendarMonth,
} from "./calculation"
import {
  BASIS_PROBLEM_CODES,
  FINANCE_PROBLEM_CODES,
  type FinanceProblemCode,
} from "../../modules/restaurant-finance/models/finance-problem"
import { unaccountedHandovers } from "./pending-handovers"
import { inChunks } from "./in-chunks"
import {
  restaurantCancellations,
  unaccountedCancellations,
} from "./cancellation-sources"
import { readParticipation } from "./participation"
import {
  serviceFeeEvidence,
  serviceFeeStanding,
  type ParticipationFacts,
  type ServiceFeeEvidence,
} from "./service-fee"
import {
  assembleStatementHeader,
  mtogoFundedFoodCredits,
  outcomesWithoutEntitlement,
  ADJUSTABLE_LATER,
  adjustableKey,
  applyAdjustedLater,
  statementDays,
  statementEntry,
  statementMonths,
  type AdjustedLater,
  type StatementHeader,
  type StatementProblem,
  type Total,
} from "./statement-rules"

/**
 * The shared statement read (#227; spec #52 §8, §10): one calculation of a
 * Restaurant's Copenhagen month for every actor surface, after that
 * surface has authorized the caller. It only reads: paging through a
 * statement never books, recognizes or closes anything.
 */

import type { StatementSnapshot } from "../../types/restaurant-statement"
import { statementSummary } from "./earnings-rules"

type Finance = RestaurantFinanceModuleService

const resolveFinance = (container: MedusaContainer) =>
  container.resolve<Finance>(RESTAURANT_FINANCE_MODULE)

const statementNotFound = () =>
  new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "statement_not_found",
    "statement_not_found",
  )

/** A booked amount as its stored exact decimal (spec #52 §10). */
const exact = (
  entry: object,
  key: "food_credit" | "commission" | "amount" | "service_fee",
) => exactAmount(entry, key)

/** A Restaurant as its statements name it and count their months from. */
export type StatementRestaurant = {
  id: string
  name: string
  created_at: Date | string
}

async function readRestaurant(container: MedusaContainer, id: string) {
  const [restaurant] = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listRestaurants(
      { id },
      { take: 1, select: ["id", "name", "created_at"], withDeleted: true },
    )
  if (!restaurant) throw statementNotFound()
  return restaurant as StatementRestaurant
}

type ProblemSource = StatementProblem["sources"][number]

const problemOf = (
  code: StatementProblem["code"],
  sources: ProblemSource[],
): StatementProblem => ({ code, count: sources.length, sources })

const handoversOf = (ids: string[]): ProblemSource[] =>
  ids.map((id) => ({ kind: "order_delivered", id }))

/** Rows read for several Restaurants at once, by Restaurant. */
function byRestaurant<T extends { restaurant_id: string }>(rows: T[]) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const group = groups.get(row.restaurant_id)
    if (group) group.push(row)
    else groups.set(row.restaurant_id, [row])
  }
  return groups
}

type AccruedFee = {
  active_dates: unknown
  amount: string
  accrued_at: string
}

/** A cancellation finance has not yet accounted for (#229). */
type UnaccountedCancellation = {
  source: ProblemSource
  /** Its qualifying moment's month. */
  original_month: string
  /** Prepared-food compensation, owed money, rather than a zero outcome. */
  compensation: boolean
}

/**
 * What every month of the request is read from: participation, fee
 * obligations and the Restaurant's cancellations still owed processing.
 */
type FeeContext = {
  restaurant: StatementRestaurant
  participation: ParticipationFacts
  accrued: Map<string, AccruedFee>
  cancellations: UnaccountedCancellation[]
  feeAdjustments: Map<string, string>
}

/** Each Restaurant's cancellations still owed processing. */
async function readUnaccountedCancellations(
  container: MedusaContainer,
  restaurant_ids: string[],
  cutoff?: Date,
): Promise<Map<string, UnaccountedCancellation[]>> {
  const owed = await unaccountedCancellations(
    container,
    (await restaurantCancellations(container, restaurant_ids)).filter(
      (order) => !cutoff || new Date(order.cancelled_at) < cutoff,
    ),
    cutoff,
  )
  const cancellations = new Map<string, UnaccountedCancellation[]>()
  for (const { order, recognition } of owed) {
    const owedBy = cancellations.get(order.restaurant_id) ?? []
    owedBy.push({
      source: recognition.source,
      original_month: copenhagenMonthOf(recognition.occurred_at),
      compensation: recognition.source.kind === "prepared_food_credit",
    })
    cancellations.set(order.restaurant_id, owedBy)
  }
  return cancellations
}

/**
 * Each Restaurant's fee context, with one query per source for all of them
 * (#292): a statement reads it for its own Restaurant, Earnings for every one.
 */
async function readFeeContexts(
  container: MedusaContainer,
  restaurants: StatementRestaurant[],
  cutoff?: Date,
): Promise<Map<string, FeeContext>> {
  const restaurant_ids = restaurants.map(({ id }) => id)
  const [participation, fees, cancellations, adjustments] = await Promise.all([
    readParticipation(container, restaurant_ids),
    resolveFinance(container).listFinanceServiceFees(
      {
        restaurant_id: restaurant_ids,
        ...(cutoff ? { accrued_at: { $lt: cutoff } } : {}),
      },
      {
        select: [
          "restaurant_id",
          "month",
          "active_dates",
          "amount",
          "raw_amount",
          "accrued_at",
        ],
        take: null,
      },
    ),
    readUnaccountedCancellations(container, restaurant_ids, cutoff),
    resolveFinance(container).listFinanceJournalEntries(
      {
        restaurant_id: restaurant_ids,
        kind: "service_fee_difference",
        ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
      },
      {
        select: [
          "restaurant_id",
          "original_month",
          "service_fee",
          "raw_service_fee",
        ],
        take: null,
      },
    ),
  ])
  const feesOf = byRestaurant(fees)
  const adjustmentsOf = byRestaurant(adjustments)
  return new Map(
    restaurants.map((restaurant): [string, FeeContext] => {
      const feeAdjustments = new Map<string, string>()
      for (const entry of adjustmentsOf.get(restaurant.id) ?? [])
        feeAdjustments.set(
          entry.original_month,
          MathBN.add(
            feeAdjustments.get(entry.original_month) ?? "0",
            exact(entry, "service_fee"),
          ).toString(),
        )
      return [
        restaurant.id,
        {
          feeAdjustments,
          restaurant,
          cancellations: cancellations.get(restaurant.id) ?? [],
          participation: participation.get(restaurant.id) ?? {
            created_at: restaurant.created_at,
            is_active: false,
            changes: [],
          },
          accrued: new Map(
            (feesOf.get(restaurant.id) ?? []).map((fee) => [
              fee.month,
              {
                active_dates: fee.active_dates,
                amount: exact(fee, "amount"),
                accrued_at: new Date(fee.accrued_at).toISOString(),
              },
            ]),
          ),
        },
      ]
    }),
  )
}

async function readFeeContext(
  container: MedusaContainer,
  restaurant: StatementRestaurant,
  cutoff?: Date,
): Promise<FeeContext> {
  return (await readFeeContexts(container, [restaurant], cutoff)).get(
    restaurant.id,
  )!
}

/**
 * The month's fee evidence as the statement shows it: the active dates and
 * calculation from the history, and whether the obligation has accrued it.
 */
function feeOf(context: FeeContext, month: string, now: Date) {
  const evidence = serviceFeeEvidence(context.participation, month, now)
  const accrued = context.accrued.get(month)
  return {
    evidence,
    accrued,
    standing: serviceFeeStanding(evidence, accrued),
  }
}

/** The service-fee evidence of a statement response (#228). */
const serviceFeeEvidenceView = (
  fee: ReturnType<typeof feeOf>,
): ServiceFeeEvidence & {
  accrual: { status: string; amount: string | null; accrued_at: string | null }
} => ({
  ...fee.evidence,
  accrual: {
    status: fee.standing.status,
    amount: fee.standing.status === "accrued" ? fee.standing.amount : null,
    accrued_at: fee.accrued?.accrued_at ?? null,
  },
})

const participationProblem = (
  code: StatementProblem["code"],
  restaurant_id: string,
): StatementProblem => ({
  code,
  count: 1,
  sources: [{ kind: "restaurant_participation", id: restaurant_id }],
})

/** Subtract every amount already recognized for this one monthly obligation. */
function feeDifferenceOwed(context: FeeContext, month: string, now: Date) {
  const fee = feeOf(context, month, now)
  if (fee.evidence.status !== "verified") return false
  const recognized = MathBN.add(
    fee.accrued?.amount ?? "0",
    context.feeAdjustments.get(month) ?? "0",
  )
  return !MathBN.eq(fee.evidence.amount, recognized)
}

/** The basis problems that name which fact is missing (#231). */
const SPECIFIC_BASIS_CODES: FinanceProblemCode[] = BASIS_PROBLEM_CODES.filter(
  (code) => code !== "missing_financial_basis",
)

type RecordedProblem = {
  code: FinanceProblemCode
  source_kind: StatementProblem["sources"][number]["kind"]
  source_id: string
}

/** A recorded problem of one Restaurant, among several Restaurants' problems. */
const sourceKey = (
  restaurant_id: string,
  { source_kind, source_id }: Omit<RecordedProblem, "code">,
) => `${restaurant_id}:${source_kind}:${source_id}`

/** The problem sources a receipt has recognized by `cutoff`, as `sourceKey`s. */
async function recognizedSources(
  container: MedusaContainer,
  restaurant_ids: string[],
  recorded: { source_id: string }[],
  cutoff?: Date,
) {
  const receipts = await inChunks(
    [...new Set(recorded.map(({ source_id }) => source_id))],
    (source_id) =>
      resolveFinance(container).listFinanceReceipts(
        {
          restaurant_id: restaurant_ids,
          source_id,
          ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
        },
        { take: null, select: ["restaurant_id", "source_kind", "source_id"] },
      ),
  )
  return new Set(
    receipts.map((receipt) => sourceKey(receipt.restaurant_id, receipt)),
  )
}

/**
 * The recorded problems that still stand at `cutoff`: a source recognized
 * since, by legacy reconciliation (#231) for instance, no longer withholds
 * anything, except a conflict, whose disagreeing payload stays unresolved.
 * Once reconciliation names the specific missing facts of a handover, its
 * earlier generic `missing_financial_basis` is not counted again. A closed
 * month reads with its boundary cutoff, so its warnings stay fixed.
 */
function standingProblems<T extends RecordedProblem>(
  restaurant_id: string,
  recorded: T[],
  recognized: Set<string>,
): T[] {
  const key = (problem: Omit<RecordedProblem, "code">) =>
    sourceKey(restaurant_id, problem)
  const named = new Set(
    recorded.filter(({ code }) => SPECIFIC_BASIS_CODES.includes(code)).map(key),
  )
  return recorded.filter(
    (problem) =>
      (problem.code === "conflicting_recognition" ||
        !recognized.has(key(problem))) &&
      !(problem.code === "missing_financial_basis" && named.has(key(problem))),
  )
}

/** What one Restaurant's month header is calculated from. */
type HeaderSources = {
  booked: (object & { original_month: string; posting_month: string })[]
  /** The month's recorded problems that still stand. */
  recorded: RecordedProblem[]
  /** Earlier months' recorded problems that still stand. */
  earlierRecorded: RecordedProblem[]
  /** Handovers of the month that finance has not accounted for. */
  pending: string[]
  /** Handovers of earlier months that finance has not accounted for. */
  earlier: string[]
  /** The month's failed deliveries. */
  failed: string[]
}

/** The month's header facts: booked amounts and visible problems. */
function headerOf(
  context: FeeContext,
  month: string,
  now: Date,
  sources: HeaderSources,
): StatementHeader {
  const restaurant_id = context.restaurant.id
  const isCurrent = month === copenhagenMonthOf(now)
  const problems: StatementProblem[] = FINANCE_PROBLEM_CODES.map((code) =>
    problemOf(
      code,
      sources.recorded
        .filter((problem) => problem.code === code)
        .map(({ source_kind, source_id }) => ({
          kind: source_kind,
          id: source_id,
        })),
    ),
  )
  const cancellationsOf = (
    compensation: boolean,
    inMonth: (original: string) => boolean,
  ) =>
    context.cancellations
      .filter((owed) => owed.compensation === compensation)
      .filter(({ original_month }) => inMonth(original_month))
      .map(({ source }) => source)
  // Earlier-source warnings belong to the posting month even after it closes.
  // The cutoff retains what was unresolved then; a handover accounted for
  // later is adjusted later by `applyAdjustedLater` (#334), never re-counted
  // here.
  problems.push(
    problemOf("recognition_pending", handoversOf(sources.pending)),
    problemOf("earlier_month_processing_pending", [
      ...handoversOf(sources.earlier),
      // Compensation of an ended month reaches this one as an adjustment.
      ...cancellationsOf(true, (original) => original < month),
    ]),
    problemOf(
      "prepared_food_credit_pending",
      cancellationsOf(true, (original) => original === month),
    ),
    problemOf(
      "cancellation_processing_pending",
      cancellationsOf(false, (original) => original === month),
    ),
    // A failed outcome has no supported responsibility journey: nothing is
    // inferred from it (spec #52 §4).
    problemOf(
      "responsibility_unknown",
      sources.failed.map((id) => ({ kind: "delivery_failed", id })),
    ),
  )
  const { standing } = feeOf(context, month, now)
  if (standing.status === "evidence_missing")
    problems.push(
      participationProblem("participation_evidence_missing", restaurant_id),
    )
  if (standing.status === "accrual_pending")
    problems.push(
      participationProblem("service_fee_accrual_pending", restaurant_id),
    )
  // Ended months whose verified fee never fully accrued: the difference
  // will reach this month as an adjustment (#230).
  const earlierMonths = statementMonths(
    context.restaurant.created_at,
    now,
  ).filter((earlier) => earlier < month)
  const unaccruedMonths = earlierMonths.filter((earlier) =>
    feeDifferenceOwed(context, earlier, now),
  )
  problems.push({
    code: "earlier_month_service_fee_pending",
    count: unaccruedMonths.length,
    sources: unaccruedMonths.map((id) => ({
      kind: "service_fee_month" as const,
      id,
    })),
  })
  const missingFees = earlierMonths.filter(
    (earlier) =>
      feeOf(context, earlier, now).evidence.status === "evidence_missing",
  )
  const earlierSources = new Map(
    sources.earlierRecorded.map(({ source_kind, source_id }) => [
      `${source_kind}:${source_id}`,
      { kind: source_kind, id: source_id },
    ]),
  )
  problems.push(
    problemOf("earlier_month_evidence_missing", [
      ...missingFees.map((id) => ({
        kind: "service_fee_month" as const,
        id,
      })),
      ...earlierSources.values(),
    ]),
  )
  return assembleStatementHeader({
    lifecycle: isCurrent ? "provisional" : "closed",
    booked: sources.booked.map((entry) => ({
      food_credit: exact(entry, "food_credit"),
      commission: exact(entry, "commission"),
      service_fee: exact(entry, "service_fee"),
      is_adjustment: entry.original_month !== entry.posting_month,
    })),
    service_fee: standing.status === "accrued" ? standing.amount : null,
    problems,
  })
}

/**
 * The month carrying each source's late accounting (#334), keyed by
 * `adjustableKey`: the posting month of its receipt, or else the month
 * finance detected its problem. A source finance has not accounted for at
 * all is left out. Asked only about sources a closed month was still waiting
 * for at its cutoff, so whatever accounts for them came after it.
 */
async function adjustmentMonths(
  container: MedusaContainer,
  sources: { kind: string; id: string }[],
): Promise<Map<string, string>> {
  const months = new Map<string, string>()
  if (!sources.length) return months
  const finance = resolveFinance(container)
  const asked = new Set(sources.map(adjustableKey))
  const ids = [...new Set(sources.map(({ id }) => id))]
  const [receipts, problems] = await Promise.all([
    inChunks(ids, (source_id) =>
      finance.listFinanceReceipts(
        { source_id },
        { select: ["source_kind", "source_id", "posting_month"], take: null },
      ),
    ),
    inChunks(ids, (source_id) =>
      finance.listFinanceProblems(
        { source_id },
        {
          select: ["source_kind", "source_id", "detected_at"],
          order: { detected_at: "ASC" },
          take: null,
        },
      ),
    ),
  ])
  const keyOf = (row: { source_kind: string; source_id: string }) =>
    adjustableKey({ kind: row.source_kind, id: row.source_id })
  for (const problem of problems) {
    const key = keyOf(problem)
    if (asked.has(key) && !months.has(key))
      months.set(key, copenhagenMonthOf(problem.detected_at))
  }
  // A booked receipt is where the source went, whatever was detected first.
  for (const receipt of receipts)
    if (asked.has(keyOf(receipt)))
      months.set(keyOf(receipt), receipt.posting_month)
  return months
}

/** The month's own sources a header still waits for that can be adjusted later. */
const adjustableSources = (problems: StatementProblem[]) =>
  problems
    .filter(({ code }) => ADJUSTABLE_LATER[code])
    .flatMap(({ sources }) => sources)

/**
 * Stored closures as they read now (#334): fixed at their boundary, except
 * that sources they waited for (handovers, prepared-food credits and
 * cancellations) that finance has accounted for since no longer withhold
 * their own booked amounts. The closures never change. One
 * lookup serves every closure, so Earnings reads a month's closures without
 * a query per Restaurant (#319).
 */
export async function withAdjustedLaterClosures(
  container: MedusaContainer,
  snapshots: StatementSnapshot[],
): Promise<StatementSnapshot[]> {
  const months = await adjustmentMonths(
    container,
    snapshots.flatMap(({ statement }) =>
      adjustableSources(statement.problems as StatementProblem[]),
    ),
  )
  return snapshots.map((snapshot) => {
    const { statement } = snapshot
    const read = applyAdjustedLater(
      {
        // The stored statement holds the header it was assembled with.
        header: statement as StatementHeader & typeof statement,
        mtogo_funded_food_credits: statement.mtogo_funded_food_credits as Total,
      },
      // A closure holds every entry of its month (`limit: null`).
      snapshot.entries.map((entry) => ({
        food_credit: entry.amounts.food_credit,
        commission: entry.amounts.commission,
        service_fee: entry.amounts.service_fee,
        funded_by: entry.funded_by,
        is_adjustment: entry.original_month !== entry.posting_month,
      })),
      months,
    )
    if (!read.adjusted_later.length)
      return {
        ...snapshot,
        statement: {
          ...statement,
          adjusted_later: statement.adjusted_later ?? [],
        },
      }
    return {
      ...snapshot,
      statement: {
        ...statement,
        ...read.header,
        mtogo_funded_food_credits: read.mtogo_funded_food_credits,
        adjusted_later: read.adjusted_later,
      },
    }
  })
}

/**
 * Each Restaurant's month header and MTOGO-funded food credits, with one
 * query per source for all of them (#292), then `headerOf` per Restaurant.
 * An ended month read with its cutoff shows its handovers adjusted later
 * (#334), unless `atCutoff`
 * asks for it exactly as it stood then, as closing stores it.
 */
async function readHeaders(
  container: MedusaContainer,
  contexts: FeeContext[],
  month: string,
  now: Date,
  cutoff?: Date,
  atCutoff = false,
): Promise<
  Map<
    string,
    {
      header: StatementHeader
      mtogo_funded_food_credits: Total
      adjusted_later: AdjustedLater[]
    }
  >
> {
  const restaurant_ids = contexts.map(({ restaurant }) => restaurant.id)
  const finance = resolveFinance(container)
  const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
  const period = copenhagenMonthPeriod(month)
  const [booked, recorded, delivered, failed] = await Promise.all([
    finance.listFinanceJournalEntries(
      {
        restaurant_id: restaurant_ids,
        posting_month: month,
        ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
      },
      {
        select: [
          "restaurant_id",
          "food_credit",
          "raw_food_credit",
          "commission",
          "raw_commission",
          "original_month",
          "posting_month",
          "service_fee",
          "raw_service_fee",
          "funded_by",
        ],
        take: null,
      },
    ),
    // The month's problems and every earlier month's.
    finance.listFinanceProblems(
      {
        restaurant_id: restaurant_ids,
        original_month: { $lte: month },
        ...(cutoff ? { detected_at: { $lt: cutoff } } : {}),
      },
      {
        select: [
          "restaurant_id",
          "original_month",
          "code",
          "source_kind",
          "source_id",
        ],
        take: null,
      },
    ),
    // The month's handovers and every earlier one.
    delivery.listDeliveredHandovers({
      restaurant_id: restaurant_ids,
      before: period.ends_at,
    }),
    delivery.listIntendedDeliveries(
      {
        restaurant_id: restaurant_ids,
        terminal_outcome: "failed",
        terminal_at: { $gte: period.starts_at, $lt: period.ends_at },
      },
      { select: ["restaurant_id", "order_id"], take: null },
    ),
  ])
  const [recognized, unaccounted] = await Promise.all([
    recognizedSources(container, restaurant_ids, recorded, cutoff),
    unaccountedHandovers(
      container,
      delivered.map(({ order_id }) => order_id),
      cutoff,
    ).then((ids) => new Set(ids)),
  ])
  const bookedOf = byRestaurant(booked)
  const recordedOf = byRestaurant(recorded)
  const unaccountedOf = byRestaurant(
    delivered.filter(({ order_id }) => unaccounted.has(order_id)),
  )
  const failedOf = byRestaurant(failed)
  const inMonth = ({ terminal_at }: { terminal_at: Date }) =>
    new Date(terminal_at) >= period.starts_at
  const read = contexts.map((context) => {
    const id = context.restaurant.id
    const own = bookedOf.get(id) ?? []
    const problems = recordedOf.get(id) ?? []
    const handovers = unaccountedOf.get(id) ?? []
    const header = headerOf(context, month, now, {
      booked: own,
      recorded: standingProblems(
        id,
        problems.filter(({ original_month }) => original_month === month),
        recognized,
      ),
      earlierRecorded: standingProblems(
        id,
        problems.filter(({ original_month }) => original_month < month),
        recognized,
      ),
      pending: handovers.filter(inMonth).map(({ order_id }) => order_id),
      earlier: handovers
        .filter((handover) => !inMonth(handover))
        .map(({ order_id }) => order_id),
      failed: (failedOf.get(id) ?? []).map(({ order_id }) => order_id),
    })
    const booked = own.map((entry) => ({
      food_credit: exact(entry, "food_credit"),
      commission: exact(entry, "commission"),
      service_fee: exact(entry, "service_fee"),
      funded_by: entry.funded_by,
      is_adjustment: entry.original_month !== entry.posting_month,
    }))
    return { id, header, booked }
  })
  // One lookup for every Restaurant's sources owed at the cutoff.
  const late =
    cutoff && !atCutoff
      ? await adjustmentMonths(
          container,
          read.flatMap(({ header }) => adjustableSources(header.problems)),
        )
      : new Map<string, string>()
  return new Map(
    read.map(({ id, header, booked }) => [
      id,
      applyAdjustedLater(
        {
          header,
          mtogo_funded_food_credits: mtogoFundedFoodCredits(
            header.totals.food_credits,
            booked,
          ),
        },
        booked,
        late,
      ),
    ]),
  )
}

async function readHeader(
  container: MedusaContainer,
  context: FeeContext,
  month: string,
  now: Date,
  cutoff?: Date,
  atCutoff = false,
) {
  return (
    await readHeaders(container, [context], month, now, cutoff, atCutoff)
  ).get(context.restaurant.id)!
}

export type StatementReadInput = {
  restaurant_id: string
  month: string
  limit: number
  offset: number
}

/**
 * Earnings (#292): each Restaurant's month as `statementSummary` sums up its
 * statement, read with one query per source for all the Restaurants instead
 * of a statement read each. It runs the statement's own header rules, so the
 * two cannot disagree; entries, receipts and day views are left out.
 */
export async function readLiveStatementSummaries(
  container: MedusaContainer,
  restaurants: StatementRestaurant[],
  month: string,
  now: Date,
  cutoff?: Date,
) {
  if (!restaurants.length) return []
  const contexts = await readFeeContexts(container, restaurants, cutoff)
  const headers = await readHeaders(
    container,
    [...contexts.values()],
    month,
    now,
    cutoff,
  )
  return restaurants.map((restaurant) => {
    const { header, mtogo_funded_food_credits } = headers.get(restaurant.id)!
    return statementSummary({
      restaurant: { id: restaurant.id, name: restaurant.name },
      ...header,
      mtogo_funded_food_credits,
    })
  })
}

/**
 * One Restaurant month: its header and whole-month totals with one page of
 * entries, newest posting first. A future month, or one before the
 * Restaurant existed, has no statement. `atCutoff` reads an ended month
 * exactly as it stood at its cutoff, for its closure to store (#334).
 */
export async function readLiveStatement(
  container: MedusaContainer,
  input: Omit<StatementReadInput, "limit"> & { limit: number | null },
  now = new Date(),
  cutoff?: Date,
  { atCutoff = false }: { atCutoff?: boolean } = {},
): Promise<StatementSnapshot> {
  if (!isCalendarMonth(input.month))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "statement_month_invalid",
      "statement_month_invalid",
    )
  const restaurant = await readRestaurant(container, input.restaurant_id)
  if (!statementMonths(restaurant.created_at, now).includes(input.month))
    throw statementNotFound()
  const context = await readFeeContext(container, restaurant, cutoff)
  const [
    { header, mtogo_funded_food_credits, adjusted_later },
    [entries, count],
    monthBooked,
    zero,
  ] = await Promise.all([
    readHeader(container, context, input.month, now, cutoff, atCutoff),
    resolveFinance(container).listAndCountFinanceJournalEntries(
      {
        restaurant_id: restaurant.id,
        posting_month: input.month,
        ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
      },
      {
        skip: input.offset,
        take: input.limit,
        order: { posted_at: "DESC", id: "DESC" },
      },
    ),
    // Every entry of the month, for the day-by-day view.
    resolveFinance(container).listFinanceJournalEntries(
      {
        restaurant_id: restaurant.id,
        posting_month: input.month,
        ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
      },
      {
        select: [
          "posted_at",
          "kind",
          "funded_by",
          "original_month",
          "posting_month",
          "food_credit",
          "raw_food_credit",
          "commission",
          "raw_commission",
          "service_fee",
          "raw_service_fee",
        ],
        take: null,
      },
    ),
    // The month's unsuccessful Orders processed with no entitlement (#229).
    resolveFinance(container).listFinanceReceipts(
      {
        restaurant_id: restaurant.id,
        source_kind: "order_cancelled",
        original_month: input.month,
        ...(cutoff ? { posted_at: { $lt: cutoff } } : {}),
      },
      { select: ["outcome"], take: null },
    ),
  ])
  const fee = feeOf(context, input.month, now)
  const receipts = entries.length
    ? await resolveFinance(container).listFinanceReceipts(
        { id: entries.map(({ receipt_id }) => receipt_id) },
        { select: ["id", "source_kind", "source_id", "outcome", "evidence"] },
      )
    : []
  const receiptOf = new Map(receipts.map((receipt) => [receipt.id, receipt]))
  const orderIds = entries.flatMap(({ order_id }) => order_id ?? [])
  const orders: { id: string; display_id?: unknown }[] = orderIds.length
    ? (
        await container.resolve(ContainerRegistrationKeys.QUERY).graph({
          entity: "order",
          fields: ["id", "display_id"],
          filters: { id: orderIds },
        })
      ).data
    : []
  const displayIdOf = new Map(
    orders.map((order) => [order.id, order.display_id as number]),
  )
  return {
    statement: {
      restaurant: { id: restaurant.id, name: restaurant.name },
      month: input.month,
      timezone: FINANCE_TIMEZONE,
      period: copenhagenMonthPeriod(input.month),
      ...header,
      currency_code: "dkk",
      amounts_exclude_vat: true,
      mtogo_funded_food_credits,
      adjusted_later,
      service_fee_evidence: serviceFeeEvidenceView(fee),
      days: statementDays({
        month: input.month,
        counted_through: fee.evidence.counted_through,
        active_dates: fee.evidence.active_dates,
        unknown_dates: fee.evidence.unknown_dates,
        booked: monthBooked.map((entry) => ({
          posted_at: entry.posted_at,
          food_credit: exact(entry, "food_credit"),
          commission: exact(entry, "commission"),
          service_fee: exact(entry, "service_fee"),
          kind: entry.kind,
        })),
      }),
      outcomes_without_entitlement: outcomesWithoutEntitlement(
        zero.map(({ outcome }) => outcome),
      ),
      verified_at: now.toISOString(),
    },
    entries: entries.map((entry) =>
      statementEntry(
        {
          ...entry,
          food_credit: exact(entry, "food_credit"),
          commission: exact(entry, "commission"),
          service_fee: exact(entry, "service_fee"),
        },
        receiptOf.get(entry.receipt_id),
        displayIdOf,
      ),
    ),
    count,
    limit: input.limit,
    offset: input.offset,
  }
}
