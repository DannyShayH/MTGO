import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import { DELIVERY_MODULE } from "../../modules/delivery"
import type DeliveryModuleService from "../../modules/delivery/service"
import { ORDER_OPERATION_MODULE } from "../../modules/order-operation"
import type OrderOperationModuleService from "../../modules/order-operation/service"
import { OPEN_ORDER_STAGES } from "../../modules/order-operation/service"
import {
  attentionFigure,
  fullRefundFigure,
  unassignedDeliveriesFigure,
  unassignedWaitingCutoff,
} from "./work-waiting"
import {
  busyHoursFigure,
  last24Hours,
  ordersPerHourFigure,
  placementsFigure,
  placementsPerDayFigure,
  previousFourWeeks,
  previousRange,
  previousSevenDays,
  DEFAULT_RANGE,
  type OperationsRange,
} from "./volume"
import { FEEDBACK_MODULE } from "../../modules/feedback"
import type FeedbackModuleService from "../../modules/feedback/service"
import { lastThirtyDays } from "../feedback/statistics-period"
import { customerRatingFigure, unfulfilledOrdersFigure } from "./reliability"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { retrieveAuthorizedStaffStep } from "../restaurant-staff/steps/retrieve-authorized-staff"
import { assertOwnRestaurantStep } from "../restaurant-staff/steps/own-restaurant"
import { staffOperations } from "./staff-view"
import { shareInFlightReads } from "../shared/in-flight-reads"
import {
  changePercent,
  processingPerDayFigure,
  processingTimeFigure,
  timesPerDayFigure,
  transitTimeFigure,
} from "./speed"

/** The whole platform, or one Restaurant's own figures. */
export type OperationsScope =
  { type: "platform" } | { type: "restaurant"; restaurant_id: string }

export type OperationsInput = {
  scope: OperationsScope
  /** The one moment every measure is calculated for, as ISO text. */
  now: string
  /**
   * The complete periods placements and times per period look back over
   * (#267); the previous seven days when left out.
   */
  range?: OperationsRange
}

/** The chosen range as one period and the unit its bars group by. */
const chosenPeriods = (input: OperationsInput) => {
  const { unit, starts_at, ends_at } = previousRange(
    new Date(input.now),
    input.range ?? DEFAULT_RANGE,
  )
  return { unit, period: { starts_at, ends_at } }
}

/** The scope as a module filter: one Restaurant's records, or all. */
const restaurantFilter = (scope: OperationsScope) =>
  scope.type === "restaurant" ? { restaurant_id: scope.restaurant_id } : {}

/** Open Orders by stage (#259). */
async function readOpenOrders(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const counts = await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .countOpenOrdersByStage(restaurantFilter(input.scope))
  const stages = OPEN_ORDER_STAGES.map((stage) => ({
    stage,
    count: counts[stage],
  }))
  return {
    // A state at one moment, not a range of time.
    period: { at: new Date(input.now).toISOString() },
    total: stages.reduce((sum, { count }) => sum + count, 0),
    stages,
    // Being open needs no recorded time, so no Order is left out.
    exclusions: [],
  }
}

/**
 * Unassigned deliveries and outstanding attention (#260), both from the
 * delivery module with the one ten-minute cutoff derived from `now`, so the
 * overlap they mark names the same Orders.
 */
async function readDeliveryWork(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
  const now = new Date(input.now)
  const filter = {
    waiting_before: unassignedWaitingCutoff(now),
    ...restaurantFilter(input.scope),
  }
  const [unassigned, attention] = await Promise.all([
    delivery.countUnassignedDeliveries(filter),
    delivery.countOutstandingAttentionByType(filter),
  ])
  const at = now.toISOString()
  return {
    unassigned_deliveries: unassignedDeliveriesFigure(unassigned, at),
    attention: attentionFigure(attention, at),
  }
}

/** Full refunds still owed (#260), pending apart from failed. */
async function readFullRefunds(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const counts = await container
    .resolve<OrderOperationModuleService>(ORDER_OPERATION_MODULE)
    .countUnresolvedFullRefunds(restaurantFilter(input.scope))
  return fullRefundFigure(counts, new Date(input.now).toISOString())
}

/**
 * Order volume (#261) and the Unfulfilled Order rate (#263): placements in
 * the last 24 hours with those now cancelled by category and the Unfulfilled
 * Orders by cause and Orders per hour over the last 24 Copenhagen clock
 * hours, all from one query (#330), and placements per period over the
 * chosen range of complete Copenhagen days, ISO weeks or months (#267), and
 * Busy hours over the four complete ISO weeks before the current one (#269),
 * each period derived from the one `now`.
 */
async function readOrderVolume(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const operations = container.resolve<OrderOperationModuleService>(
    ORDER_OPERATION_MODULE,
  )
  const now = new Date(input.now)
  const scope = restaurantFilter(input.scope)
  const rolling24Hours = last24Hours(now)
  const range = chosenPeriods(input)
  const fourWeeks = previousFourWeeks(now)
  const [recent, byPeriod, byWeekdayHour] = await Promise.all([
    // The 24 clock hours of Orders per hour lie within the last 24 hours.
    operations.countPlacementsByHourAndOutcome(rolling24Hours, scope),
    operations.countPlacementsByCopenhagenPeriod(
      range.period,
      range.unit,
      scope,
    ),
    operations.countPlacementsByCopenhagenWeekdayHour(
      { starts_at: fourWeeks.starts_at, ends_at: fourWeeks.ends_at },
      scope,
    ),
  ])
  return {
    placements: placementsFigure(recent, rolling24Hours),
    orders_per_hour: ordersPerHourFigure(recent, now),
    placements_per_day: placementsPerDayFigure(byPeriod, now, input.range),
    busy_hours: busyHoursFigure(byWeekdayHour, now),
    unfulfilled_orders: unfulfilledOrdersFigure(recent, rolling24Hours),
  }
}

/**
 * The periods both time measures (#262) average over, in the order their
 * modules are asked for them: the last 24 hours, the previous seven complete
 * Copenhagen days they compare with whatever the range, and the chosen range
 * (#267) unless it is those seven days.
 */
const speedPeriods = (input: OperationsInput) => {
  const now = new Date(input.now)
  const rolling24Hours = last24Hours(now)
  const { starts_at, ends_at } = previousSevenDays(now)
  const sevenDays = { starts_at, ends_at }
  const range = chosenPeriods(input)
  const isSevenDays = (input.range ?? DEFAULT_RANGE) === "7_days"
  return {
    rolling24Hours,
    sevenDays,
    range,
    all: isSevenDays
      ? [rolling24Hours, sevenDays]
      : [rolling24Hours, sevenDays, range.period],
  }
}

/** A time measure's last 24 hours with their change from the seven days. */
const comparedWithWeek = <Figure extends { average_seconds: number | null }>(
  current: Figure,
  previous: Figure,
) => ({
  ...current,
  previous_7_days_average_seconds: previous.average_seconds,
  change_from_previous_7_days_percent: changePercent(
    current.average_seconds,
    previous.average_seconds,
  ),
})

/**
 * Order processing time (#262), averaged by the Order-operation module from
 * placement to handover.
 */
async function readProcessingTime(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const operations = container.resolve<OrderOperationModuleService>(
    ORDER_OPERATION_MODULE,
  )
  const { rolling24Hours, sevenDays, range, all } = speedPeriods(input)
  const scope = restaurantFilter(input.scope)
  const [[day, week, rangeTotal = week], byPeriod] = await Promise.all([
    operations.averageProcessingTimes(all, scope),
    operations.averageProcessingTimeByCopenhagenPeriod(
      range.period,
      range.unit,
      scope,
    ),
  ])
  return {
    processing_time: comparedWithWeek(
      processingTimeFigure(day, rolling24Hours),
      processingTimeFigure(week, sevenDays),
    ),
    rangeTotal,
    byPeriod,
  }
}

/**
 * Delivery transit time (#262), averaged by the delivery module from pickup
 * to handover. It selects by handover time over the same periods as the
 * processing time, so they describe the same Orders without one module
 * reading the other's records.
 */
async function readTransitTime(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const delivery = container.resolve<DeliveryModuleService>(DELIVERY_MODULE)
  const { rolling24Hours, sevenDays, range, all } = speedPeriods(input)
  const scope = restaurantFilter(input.scope)
  const [[day, week, rangeTotal = week], byPeriod] = await Promise.all([
    delivery.averageTransitTimes(all, scope),
    delivery.averageTransitTimeByCopenhagenPeriod({
      ...range.period,
      unit: range.unit,
      ...scope,
    }),
  ])
  return {
    delivery_transit_time: comparedWithWeek(
      transitTimeFigure(day, rolling24Hours),
      transitTimeFigure(week, sevenDays),
    ),
    rangeTotal,
    byPeriod,
  }
}

/**
 * The average Customer rating (#263): #51's platform-wide experience rating
 * for its last 30 days, from the Feedback module. A Restaurant's own view
 * has none: its food rating stays on the Ratings page, and the experience
 * rating describes the whole service (ADR-0008).
 */
async function readCustomerRating(
  container: MedusaContainer,
  input: OperationsInput,
) {
  if (input.scope.type === "restaurant") return null
  const period = lastThirtyDays(new Date(input.now))
  const experience = await container
    .resolve<FeedbackModuleService>(FEEDBACK_MODULE)
    .experienceRatings(period)
  return customerRatingFigure(experience, period)
}

/** The moment and scope every response states. */
const momentAndScope = (input: OperationsInput) => ({
  as_of: new Date(input.now).toISOString(),
  scope: input.scope,
})

/** Every operations figure, as operators see them. */
async function readOperatorFigures(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const [open_orders, work, full_refunds, volume, processing, transit, rating] =
    await Promise.all([
      readOpenOrders(container, input),
      readDeliveryWork(container, input),
      readFullRefunds(container, input),
      readOrderVolume(container, input),
      readProcessingTime(container, input),
      readTransitTime(container, input),
      readCustomerRating(container, input),
    ])
  return {
    ...momentAndScope(input),
    open_orders,
    ...work,
    full_refunds,
    ...volume,
    processing_time: processing.processing_time,
    delivery_transit_time: transit.delivery_transit_time,
    times_per_day: timesPerDayFigure(
      {
        processing: processing.byPeriod,
        transit: transit.byPeriod,
        processingTotal: processing.rangeTotal,
        transitTotal: transit.rangeTotal,
      },
      new Date(input.now),
      input.range,
    ),
    customer_rating: rating,
  }
}

/**
 * The figures Restaurant staff see (#264), from the same reads operators'
 * figures come from. Operator-only figures are not calculated (#330).
 */
async function readStaffFigures(
  container: MedusaContainer,
  input: OperationsInput,
) {
  const [open_orders, volume, processing] = await Promise.all([
    readOpenOrders(container, input),
    readOrderVolume(container, input),
    readProcessingTime(container, input),
  ])
  return staffOperations({
    ...momentAndScope(input),
    open_orders,
    ...volume,
    processing_time: processing.processing_time,
    times_per_day: processingPerDayFigure(
      {
        processing: processing.byPeriod,
        processingTotal: processing.rangeTotal,
      },
      new Date(input.now),
      input.range,
    ),
  })
}

const shareOperatorFigures =
  shareInFlightReads<Awaited<ReturnType<typeof readOperatorFigures>>>()

/** Only reads for moments this close together may share their figures. */
const SHARED_MOMENT_MS = 5000

/**
 * The operator figures, read once for requests that want the same scope and
 * range while that read is still running (#330). Every operator watching
 * the platform asks for the same figures, and nothing is kept once they are
 * read: `as_of` states the moment they were read for.
 */
const readOperatorFiguresStep = createStep(
  "read-operator-figures",
  async (input: OperationsInput, { container }) =>
    new StepResponse(
      await shareOperatorFigures(
        // One object for every request, unlike a module service (#328).
        container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
        JSON.stringify([
          restaurantFilter(input.scope),
          input.range ?? DEFAULT_RANGE,
          Math.floor(Date.parse(input.now) / SHARED_MOMENT_MS),
        ]),
        () => readOperatorFigures(container, input),
      ),
    ),
)

const readStaffFiguresStep = createStep(
  "read-staff-figures",
  async (input: OperationsInput, { container }) =>
    new StepResponse(await readStaffFigures(container, input)),
)

/**
 * Refuses an operator's choice of a Restaurant that does not exist with
 * NOT_FOUND, so a mistyped choice is never shown as a quiet Restaurant.
 * Deactivated Restaurants exist and keep their history.
 */
const assertScopedRestaurantStep = createStep(
  "assert-scoped-restaurant",
  async (input: OperationsInput, { container }) => {
    if (input.scope.type === "restaurant")
      await container
        .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        .retrieveRestaurant(input.scope.restaurant_id, { select: ["id"] })
    return new StepResponse(undefined)
  },
)

/**
 * `GET /admin/operations` (#54): the platform, or one Restaurant the
 * operator chose (#264). It takes a scope and one explicit `now` and derives
 * every period from it, so each response states the moment it describes.
 * Each owning module aggregates its own records in the database; this
 * workflow only combines them, in one step because its cost is the number
 * of queries and steps, not any one query (#330). A Restaurant view keeps
 * the operator-only figures and has no Customer rating.
 */
export const readAdminOperationsWorkflow = createWorkflow(
  "read-admin-operations",
  function (input: OperationsInput) {
    assertScopedRestaurantStep(input)
    return new WorkflowResponse(readOperatorFiguresStep(input))
  },
)

/**
 * `GET /partner/restaurants/:id/operations` (#264): the staff member's own
 * Restaurant through the same reads operators' figures for it come from, over
 * the same ranges (#268), cut to the staff measures. Access follows the statements rules (ADR-0017):
 * authorized staff of this very Restaurant, also after deactivation;
 * another Restaurant is not found and revoked staff are refused.
 */
export const readRestaurantOperationsWorkflow = createWorkflow(
  "read-restaurant-operations",
  function (input: {
    staff_id: string
    restaurant_id: string
    now: string
    /** The range staff chose (#268); the previous seven days when left out. */
    range?: OperationsRange
  }) {
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const authorized = assertOwnRestaurantStep(
      transform({ input, current }, ({ input, current }) => ({
        id: input.restaurant_id,
        staff_restaurant_id: current.restaurant.id,
      })),
    )
    const figures = readStaffFiguresStep(
      // `authorized` only orders the read after authorization.
      transform({ input, authorized }, ({ input }) => ({
        scope: {
          type: "restaurant" as const,
          restaurant_id: input.restaurant_id,
        },
        now: input.now,
        range: input.range,
      })),
    )
    return new WorkflowResponse(figures)
  },
)
