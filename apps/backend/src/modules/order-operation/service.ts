import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Context } from "@medusajs/framework/types"
import {
  BigNumber,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils"
import OrderOperation, {
  type CancellationCategory,
  type DeliveryOutcome,
  type OrderOperationState,
} from "./models/order-operation"
import FoodCredit from "./models/food-credit"
import PurchaseReview from "./models/purchase-review"
import RefundObligation, {
  type RefundOutcome,
} from "./models/refund-obligation"
import RefundAttempt, {
  type RefundAttemptOutcome,
} from "./models/refund-attempt"
import type { RefundPercentage } from "./refund-percentages"

/**
 * Where an Open Order is (#259), in the order work moves through them. A
 * pickup is only ever recorded for ready food, and an agent assigned while
 * the kitchen still works counts with the kitchen.
 */
export const OPEN_ORDER_STAGES = [
  "awaiting_acceptance",
  "accepted_or_preparing",
  "ready_unassigned",
  "assigned_not_picked_up",
  "picked_up",
] as const
export type OpenOrderStage = (typeof OPEN_ORDER_STAGES)[number]

/**
 * The stage rule, evaluated in the database so one grouped query counts
 * every stage: pickup first (only ever recorded for ready food), then the
 * kitchen state, then the copied assignment.
 */
const OPEN_ORDER_STAGE_SQL = `case
  when o.delivery_picked_up_at is not null then 'picked_up'
  when o.state = 'awaiting_acceptance' then 'awaiting_acceptance'
  when o.state in ('accepted', 'preparing') then 'accepted_or_preparing'
  when o.delivery_assigned_at is null then 'ready_unassigned'
  else 'assigned_not_picked_up'
end`

/** A range of time: from `starts_at`, inclusive, to `ends_at`, exclusive. */
export type PlacementPeriod = { starts_at: string; ends_at: string }

/** A Copenhagen calendar period to group by: a day, an ISO week or a month. */
export type CopenhagenUnit = "day" | "week" | "month"

/**
 * The first Copenhagen date of the day, ISO week (PostgreSQL's weeks start
 * on Monday) or month a timestamp column falls in, as `starts_on`.
 */
const copenhagenPeriodOf = (
  manager: EntityManager,
  column: string,
  unit: CopenhagenUnit,
) =>
  manager
    .getKnex()
    .raw(
      "to_char(date_trunc(?, ?? at time zone 'Europe/Copenhagen'), 'YYYY-MM-DD') as starts_on",
      [unit, column],
    )

/**
 * How a placed Order stands now (#263): cancelled by a category, ended by
 * its delivery outcome, or still open.
 */
export type PlacementOutcome = CancellationCategory | DeliveryOutcome | "open"

/**
 * The outcome rule, evaluated in the database so one grouped query counts
 * all. A cancelled record always has a category: its one write,
 * `cancelWithRefundObligation`, sets both together.
 */
const PLACEMENT_OUTCOME_SQL = `case
  when o.state = 'cancelled' then o.cancellation_category
  when o.delivery_outcome is not null then o.delivery_outcome
  else 'open'
end`

/** Order processing time as the database averages it (#262). */
export type ProcessingTimeCounts = {
  /**
   * As soon as possible Orders handed over in the period with a placement
   * time; Scheduled Orders are counted apart (#304).
   */
  included: number
  /** Their average from placement to handover, null when none is included. */
  average_seconds: number | null
  /** Orders handed over in the period without a placement time (legacy). */
  no_placement_time: number
  /** Orders delivered without a handover time, placed in the period. */
  no_handover_time: number
  /** Scheduled Orders handed over in the period (#304). */
  scheduled_order: number
}

/** How long one phase took (#308); null times when it has no samples. */
export type PhaseSpread = {
  /** Qualifying Orders with both of the phase's timestamps. */
  samples: number
  median_seconds: number | null
  p80_seconds: number | null
}

/** A Restaurant's recent pace, for the Arrival estimate (#308). */
export type RestaurantPhaseStatistics = {
  qualifying_orders: number
  /** Acceptance to preparation started. */
  to_preparation: PhaseSpread
  /** Preparation started to ready. */
  preparation: PhaseSpread
  /** Ready to picked up. */
  to_pickup: PhaseSpread
}

const PHASE_STATISTICS_DAYS = 30

/** The columns each phase starts and ends at. */
const PHASE_COLUMNS = {
  to_preparation: ["o.accepted_at", "o.preparation_started_at"],
  preparation: ["o.preparation_started_at", "o.ready_at"],
  to_pickup: ["o.ready_at", "o.delivery_picked_up_at"],
} as const
type Phase = keyof typeof PHASE_COLUMNS

export type CancellationCommand = {
  /** The record and the revision and state the caller decided on. */
  id: string
  order_id: string
  revision: number
  /** The state the decision was made in, repeated by the guarded write. */
  state: OrderOperationState
  cancelled_at: Date
  cancelled_by: string
  category: CancellationCategory
  note: string | null
  /** The refund owed, or null when nothing was captured. */
  refund: {
    payment_id: string
    /** Medusa monetary value as a decimal string, never float arithmetic. */
    amount: string
    currency_code: string
    /** A Partial refund's share and the rest, retained (#293). */
    refund_percentage?: RefundPercentage
    retained_amount?: string
    /**
     * What the Customer paid, the payment's captures (#312); recorded only
     * with a Partial refund, the one view that shows it.
     */
    paid_amount: string
  } | null
  /** The prepared-food credit owed with this cancellation (#162), if any. */
  food_credit?: {
    restaurant_id: string
    /** Exact decimal string, excluding VAT. */
    amount: string
    currency_code: string
    reason: CancellationCategory
    preparation_started_at: Date
    ready_at: Date | null
  } | null
}

export type RefundAttemptRecord = {
  /** The obligation and the outcome the attempt leaves on it. */
  obligation: {
    id: string
    status: RefundOutcome
    failure_code: string | null
    refund_id?: string
    succeeded_at?: Date
  }
  /** The history entry: when, by whom and how it ended. */
  attempt: {
    order_id: string
    attempted_at: Date
    attempted_by: string
    outcome: RefundAttemptOutcome
    failure_code: string | null
  }
}

/** A database average or percentile as a number; no rows give none. */
const numberOrNull = (value: string | null) =>
  value === null ? null : Number(value)

/** A Partial refund carries its share and the rest, retained (#293). */
const isPartialRefund = (
  refund: CancellationCommand["refund"],
): refund is NonNullable<CancellationCommand["refund"]> & {
  retained_amount: string
} => refund?.retained_amount !== undefined

/**
 * The provider key of an Order's one refund obligation, named for the kind
 * of refund in the glossary (#314). Only a new obligation gets one: every
 * attempt, a retry included, sends the key stored with the obligation, so
 * obligations stored before #314 keep their `mtogo-full-refund:` key.
 */
export const refundIdempotencyKey = ({
  order_id,
  refund,
}: Pick<CancellationCommand, "order_id" | "refund">) =>
  isPartialRefund(refund)
    ? `mtogo-partial-refund:${order_id}`
    : `mtogo-full-refund:${order_id}`

class OrderOperationModuleService extends MedusaService({
  OrderOperation,
  PurchaseReview,
  RefundObligation,
  RefundAttempt,
  FoodCredit,
}) {
  /**
   * Counts Open Orders by stage in the database (#259): Orders not cancelled
   * and without a delivery outcome, with or without a placement time. One
   * grouped query gives every stage, so the stages always add up to the
   * total. Every stage is returned, zero when nothing is in it.
   */
  @InjectManager()
  async countOpenOrdersByStage(
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<Record<OpenOrderStage, number>> {
    const manager = context.manager as EntityManager
    const open = manager
      .getKnex()("order_operation as o")
      .whereNot("o.state", "cancelled")
      .whereNull("o.delivery_outcome")
      .whereNull("o.deleted_at")
    if (scope.restaurant_id) open.where("o.restaurant_id", scope.restaurant_id)
    const rows = (await open
      .select(manager.getKnex().raw(`${OPEN_ORDER_STAGE_SQL} as stage`))
      .count({ count: "*" })
      .groupBy("stage")) as unknown as { stage: string; count: string }[]
    const counts = Object.fromEntries(
      OPEN_ORDER_STAGES.map((stage) => [stage, 0]),
    ) as Record<OpenOrderStage, number>
    for (const { stage, count } of rows)
      counts[stage as OpenOrderStage] = Number(count)
    return counts
  }

  /**
   * The Orders placed in a period, from `starts_at` inclusive to `ends_at`
   * exclusive, as a query each placement count groups differently (#261).
   * Selected by placement time alone, so the placement-time index serves it.
   */
  private placementsIn(
    manager: EntityManager,
    period: PlacementPeriod,
    scope: { restaurant_id?: string },
  ) {
    const query = manager
      .getKnex()("order_operation as o")
      .whereNull("o.deleted_at")
      .where("o.placed_at", ">=", new Date(period.starts_at))
      .where("o.placed_at", "<", new Date(period.ends_at))
    if (scope.restaurant_id) query.where("o.restaurant_id", scope.restaurant_id)
    return query
  }

  /**
   * Counts the Orders placed in a period by the Copenhagen day, ISO week
   * (from Monday) or calendar month they were placed in (#261, #267), each
   * as its first date, `YYYY-MM-DD`, whatever the database session's time
   * zone. Selected by placement time alone, so the placement-time index
   * serves any range.
   */
  @InjectManager()
  async countPlacementsByCopenhagenPeriod(
    period: PlacementPeriod,
    unit: CopenhagenUnit,
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<{ starts_on: string; count: number }[]> {
    const manager = context.manager as EntityManager
    const rows = (await this.placementsIn(manager, period, scope)
      .select(copenhagenPeriodOf(manager, "o.placed_at", unit))
      .count({ count: "*" })
      .groupBy("starts_on")) as { starts_on: string; count: string }[]
    return rows.map(({ starts_on, count }) => ({
      starts_on,
      count: Number(count),
    }))
  }

  /**
   * Counts the Orders placed in a period by the Copenhagen ISO weekday (1
   * for Monday to 7 for Sunday) and clock hour (0 to 23) they were placed in
   * (#269), whatever the database session's time zone. Both 02:00 hours of
   * the night the clocks go back fall in hour 2, and the night they go
   * forward has no hour 2. One grouped query, selected by placement time
   * alone, so the placement-time index serves it.
   */
  @InjectManager()
  async countPlacementsByCopenhagenWeekdayHour(
    period: PlacementPeriod,
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<{ weekday: number; hour: number; count: number }[]> {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const local = "o.placed_at at time zone 'Europe/Copenhagen'"
    const rows = (await this.placementsIn(manager, period, scope)
      .select(
        knex.raw(`extract(isodow from ${local})::int as weekday`),
        knex.raw(`extract(hour from ${local})::int as hour`),
      )
      .count({ count: "*" })
      .groupBy("weekday", "hour")) as {
      weekday: number | string
      hour: number | string
      count: string
    }[]
    return rows.map(({ weekday, hour, count }) => ({
      weekday: Number(weekday),
      hour: Number(hour),
      count: Number(count),
    }))
  }

  /**
   * Counts the Orders placed in a period by the hour they were placed in, as
   * each hour's start (#261), and how they stand now (#263): the
   * cancellation category of a cancelled Order (which wins over a delivery
   * that then ended `not_delivered`), else the delivery outcome, else
   * `open`. One grouped query (#330), so the placements per hour, the
   * cancellations, the Unfulfilled Orders with their causes, the delivered
   * and the still-open Orders always add up to the placements.
   *
   * Hours are counted on the UTC clock: Copenhagen's offset is whole hours,
   * so each is one Copenhagen clock hour, and the repeated hour when the
   * clocks go back stays two hours.
   */
  @InjectManager()
  async countPlacementsByHourAndOutcome(
    period: PlacementPeriod,
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<
    { starts_at: string; outcome: PlacementOutcome; count: number }[]
  > {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const rows = (await this.placementsIn(manager, period, scope)
      .select(
        knex.raw(
          "floor(extract(epoch from o.placed_at) / 3600)::bigint as hour",
        ),
        knex.raw(`${PLACEMENT_OUTCOME_SQL} as outcome`),
      )
      .count({ count: "*" })
      .groupBy("hour", "outcome")) as {
      hour: string
      outcome: string
      count: string
    }[]
    return rows.map(({ hour, outcome, count }) => ({
      starts_at: new Date(Number(hour) * 3600 * 1000).toISOString(),
      outcome: outcome as PlacementOutcome,
      count: Number(count),
    }))
  }

  /** Delivered records, not deleted, optionally of one Restaurant (#262). */
  private delivered(manager: EntityManager, scope: { restaurant_id?: string }) {
    const query = manager
      .getKnex()("order_operation as o")
      .whereNull("o.deleted_at")
      .where("o.delivery_outcome", "delivered")
    if (scope.restaurant_id) query.where("o.restaurant_id", scope.restaurant_id)
    return query
  }

  /**
   * Delivered records handed over in a period, from `starts_at` inclusive to
   * `ends_at` exclusive, with the placement-to-handover columns the
   * processing time per Copenhagen period groups (#262). Selected by handover
   * time alone, so the delivery-end-time index serves it. Only as soon as
   * possible Orders are averaged: a Scheduled Order waits for its requested
   * time, so its placement-to-handover time is not kitchen speed (#304).
   */
  private handedOverIn(
    manager: EntityManager,
    period: PlacementPeriod,
    scope: { restaurant_id?: string },
  ) {
    const knex = manager.getKnex()
    return this.delivered(manager, scope)
      .where("o.delivery_ended_at", ">=", new Date(period.starts_at))
      .where("o.delivery_ended_at", "<", new Date(period.ends_at))
      .select(
        knex.raw(
          "count(o.placed_at) filter (where o.requested_delivery_at is null) as included",
        ),
        knex.raw(
          "avg(extract(epoch from o.delivery_ended_at - o.placed_at)) filter (where o.requested_delivery_at is null) as average_seconds",
        ),
      )
  }

  /**
   * Averages Order processing time in the database (#262) for each of the
   * given periods, in their order: from `placed_at` to the copied handover
   * time, for Orders delivered with a handover time in the period (selected
   * by handover time, so the delivery-end-time index serves it). Cancelled
   * and not-delivered Orders are never in it. Missing data is counted by
   * reason, never averaged as zero: a handed-over Order without a placement
   * time (legacy), and a delivered Order without a handover time, which can
   * only be placed in the period by its placement. A Scheduled Order handed
   * over in the period is counted apart (#304).
   *
   * Two queries however many periods (#330): each reads from the first
   * period's start to the last one's end and counts every period apart.
   */
  @InjectManager()
  async averageProcessingTimes(
    periods: PlacementPeriod[],
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<ProcessingTimeCounts[]> {
    if (!periods.length) return []
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const bounds = periods.map(({ starts_at, ends_at }) => [
      new Date(starts_at),
      new Date(ends_at),
    ])
    const first = new Date(Math.min(...bounds.map(([start]) => +start)))
    const last = new Date(Math.max(...bounds.map(([, end]) => +end)))
    const handedOverQuery = this.delivered(manager, scope)
      .where("o.delivery_ended_at", ">=", first)
      .where("o.delivery_ended_at", "<", last)
    const withoutHandoverQuery = this.delivered(manager, scope)
      .whereNull("o.delivery_ended_at")
      .where("o.placed_at", ">=", first)
      .where("o.placed_at", "<", last)
    bounds.forEach((bound, index) => {
      const handed = "o.delivery_ended_at >= ? and o.delivery_ended_at < ?"
      handedOverQuery.select(
        knex.raw(
          `count(o.placed_at) filter (where o.requested_delivery_at is null and ${handed}) as included_${index}`,
          bound,
        ),
        knex.raw(
          `avg(extract(epoch from o.delivery_ended_at - o.placed_at)) filter (where o.requested_delivery_at is null and ${handed}) as average_seconds_${index}`,
          bound,
        ),
        knex.raw(
          `count(*) filter (where o.placed_at is null and ${handed}) as no_placement_time_${index}`,
          bound,
        ),
        // A legacy Order is counted once, under no_placement_time.
        knex.raw(
          `count(*) filter (where o.requested_delivery_at is not null and o.placed_at is not null and ${handed}) as scheduled_order_${index}`,
          bound,
        ),
      )
      withoutHandoverQuery.select(
        knex.raw(
          `count(*) filter (where o.placed_at >= ? and o.placed_at < ?) as no_handover_time_${index}`,
          bound,
        ),
      )
    })
    const [handedOver] = (await handedOverQuery) as Record<
      string,
      string | null
    >[]
    const [withoutHandover] = (await withoutHandoverQuery) as Record<
      string,
      string
    >[]
    return periods.map((_, index) => ({
      included: Number(handedOver[`included_${index}`]),
      average_seconds: numberOrNull(handedOver[`average_seconds_${index}`]),
      no_placement_time: Number(handedOver[`no_placement_time_${index}`]),
      no_handover_time: Number(withoutHandover[`no_handover_time_${index}`]),
      scheduled_order: Number(handedOver[`scheduled_order_${index}`]),
    }))
  }

  /**
   * Averages Order processing time per Copenhagen day, ISO week or month of
   * the handover (#262, #267), each as its first date, `YYYY-MM-DD`. A
   * period without handovers is absent, and one with only Scheduled Orders
   * has none included and no average (#304); exclusions are counted once
   * for the whole range by `averageProcessingTimes`.
   */
  @InjectManager()
  async averageProcessingTimeByCopenhagenPeriod(
    period: PlacementPeriod,
    unit: CopenhagenUnit,
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<
    { starts_on: string; included: number; average_seconds: number | null }[]
  > {
    const manager = context.manager as EntityManager
    const rows = (await this.handedOverIn(manager, period, scope)
      .select(copenhagenPeriodOf(manager, "o.delivery_ended_at", unit))
      .groupBy("starts_on")) as {
      starts_on: string
      included: string
      average_seconds: string | null
    }[]
    return rows.map((row) => ({
      starts_on: row.starts_on,
      included: Number(row.included),
      average_seconds: numberOrNull(row.average_seconds),
    }))
  }

  /**
   * How long a Restaurant's phases took (#308): the median and 80th
   * percentile of each phase over its as soon as possible Orders delivered
   * in the 30 days before `now`. A phase counts the Orders with both of its
   * timestamps. One query, served by the Restaurant's handover-time index.
   */
  @InjectManager()
  async restaurantPhaseStatistics(
    restaurant_id: string,
    now: Date,
    @MedusaContext() context: Context = {},
  ): Promise<RestaurantPhaseStatistics> {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const from = new Date(
      now.getTime() - PHASE_STATISTICS_DAYS * 24 * 60 * 60 * 1000,
    )
    const query = this.delivered(manager, { restaurant_id })
      .where("o.delivery_ended_at", ">=", from)
      .where("o.delivery_ended_at", "<", now)
      .whereNull("o.requested_delivery_at")
      .select(knex.raw("count(*) as qualifying_orders"))
    for (const [phase, [start, end]] of Object.entries(PHASE_COLUMNS)) {
      // Null, and so in no aggregate, unless both timestamps are recorded.
      const seconds = `extract(epoch from ${end} - ${start})`
      query.select(
        knex.raw(`count(${seconds}) as ${phase}_samples`),
        knex.raw(
          `percentile_cont(0.5) within group (order by ${seconds}) as ${phase}_median`,
        ),
        knex.raw(
          `percentile_cont(0.8) within group (order by ${seconds}) as ${phase}_p80`,
        ),
      )
    }
    const [row] = (await query) as Record<string, string | null>[]
    const spread = (phase: Phase): PhaseSpread => ({
      samples: Number(row[`${phase}_samples`]),
      median_seconds: numberOrNull(row[`${phase}_median`]),
      p80_seconds: numberOrNull(row[`${phase}_p80`]),
    })
    return {
      qualifying_orders: Number(row.qualifying_orders),
      to_preparation: spread("to_preparation"),
      preparation: spread("preparation"),
      to_pickup: spread("to_pickup"),
    }
  }

  /**
   * Counts Full refunds still owed (#260), pending apart from failed, in one
   * query; succeeded refunds are resolved and left out. One Restaurant's are
   * found through its Orders' operation records in this module.
   */
  @InjectManager()
  async countUnresolvedFullRefunds(
    scope: { restaurant_id?: string } = {},
    @MedusaContext() context: Context = {},
  ): Promise<{ pending: number; failed: number }> {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const query = knex("refund_obligation as r")
      .whereIn("r.status", ["pending", "failed"])
      .whereNull("r.deleted_at")
      .select(
        knex.raw("count(*) filter (where r.status = 'pending') as pending"),
        knex.raw("count(*) filter (where r.status = 'failed') as failed"),
      )
    if (scope.restaurant_id)
      query
        .join("order_operation as o", "o.order_id", "r.order_id")
        .whereNull("o.deleted_at")
        .where("o.restaurant_id", scope.restaurant_id)
    const [row] = (await query) as { pending: string; failed: string }[]
    return { pending: Number(row.pending), failed: Number(row.failed) }
  }

  /**
   * Records how a refund attempt ended (#197): the outcome on the obligation
   * and one new history entry, in one transaction, so the history never
   * claims an outcome the obligation does not show. Entries are only ever
   * created; nothing in this module updates or deletes one.
   */
  @InjectManager()
  @InjectTransactionManager()
  async recordRefundAttempt(
    record: RefundAttemptRecord,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    await this.updateRefundObligations(record.obligation, context)
    await this.createRefundAttempts(
      { refund_obligation_id: record.obligation.id, ...record.attempt },
      context,
    )
  }

  /**
   * Commits a business cancellation, its full-refund obligation and any
   * prepared-food credit together (#143, #162), before any provider is
   * contacted. The update's selector repeats the revision and state the
   * caller read, so a stale decision writes nothing and returns false. The
   * unique `order_id` of each obligation keeps a second cancellation from
   * owing a second refund or credit.
   */
  @InjectManager()
  @InjectTransactionManager()
  async cancelWithRefundObligation(
    command: CancellationCommand,
    @MedusaContext() context: Context = {},
  ): Promise<boolean> {
    const updated = await this.updateOrderOperations(
      {
        selector: {
          id: command.id,
          revision: command.revision,
          state: command.state,
        },
        data: {
          state: "cancelled",
          cancelled_at: command.cancelled_at,
          cancelled_by: command.cancelled_by,
          cancellation_category: command.category,
          cancellation_note: command.note,
          revision: command.revision + 1,
        },
      },
      context,
    )
    if (!updated.length) return false
    if (command.refund)
      await this.createRefundObligations(
        {
          order_id: command.order_id,
          payment_id: command.refund.payment_id,
          // Exact decimal: the generated input type says `number`, but a
          // bigNumber property stores a BigNumber without float rounding.
          amount: new BigNumber(command.refund.amount) as unknown as number,
          currency_code: command.refund.currency_code,
          ...(isPartialRefund(command.refund) && {
            refund_percentage: command.refund.refund_percentage,
            retained_amount: new BigNumber(
              command.refund.retained_amount,
            ) as unknown as number,
            paid_amount: new BigNumber(
              command.refund.paid_amount,
            ) as unknown as number,
          }),
          // Stable for the Order's one obligation: every attempt sends the
          // stored key, never a newly built one (#314).
          idempotency_key: refundIdempotencyKey(command),
        },
        context,
      )
    if (command.food_credit)
      await this.createFoodCredits(
        {
          order_id: command.order_id,
          ...command.food_credit,
          amount: new BigNumber(
            command.food_credit.amount,
          ) as unknown as number,
          commission_amount: new BigNumber(0) as unknown as number,
          funded_by: "mtogo",
        },
        context,
      )
    return true
  }
}

export default OrderOperationModuleService
