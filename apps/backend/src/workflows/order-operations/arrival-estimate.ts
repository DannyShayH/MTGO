import type { TerminalOutcome } from "../../modules/delivery/models/intended-delivery"
import type { OrderOperationState } from "../../modules/order-operation/models/order-operation"
import type {
  PhaseSpread,
  RestaurantPhaseStatistics,
} from "../../modules/order-operation/service"
import { copenhagenParts } from "../shared/copenhagen-time"

const MINUTE_MS = 60_000
const ROUNDING_MS = 5 * MINUTE_MS
const MINIMUM_WIDTH_MS = 10 * MINUTE_MS

/** Minutes each phase before the trip takes, from the milestone that starts it. */
export type PhaseMinutes = {
  /** Acceptance to preparation started. */
  to_preparation: number
  /** Preparation started to ready. */
  preparation: number
  /** Ready to picked up. */
  to_pickup: number
}

/**
 * Where an estimate's phase times come from (Arrival estimates spec): the
 * lower bound adds the `earliest` phase times and the upper bound the
 * `latest` ones. Platform defaults use the same times for both; the
 * Restaurant's history (#308) uses medians and 80th percentiles.
 */
export type EstimateBasis = {
  name: "platform_defaults" | "restaurant_history"
  earliest: PhaseMinutes
  latest: PhaseMinutes
}

const DEFAULT_PHASES: PhaseMinutes = {
  to_preparation: 3,
  preparation: 12,
  to_pickup: 10,
}

export const PLATFORM_DEFAULTS: EstimateBasis = {
  name: "platform_defaults",
  earliest: DEFAULT_PHASES,
  latest: DEFAULT_PHASES,
}

type Statistic = "median_seconds" | "p80_seconds"

/** The Orders a Restaurant's history needs, and the samples each phase needs. */
const MINIMUM_HISTORY = 5

/**
 * The basis a Restaurant's phase statistics give (#308): its own history
 * from five qualifying Orders, the platform defaults below that. In a
 * history, a phase with fewer than five samples (staff skipped a milestone)
 * keeps its default in both bounds.
 */
export function estimateBasisOf(
  statistics: RestaurantPhaseStatistics,
): EstimateBasis {
  if (statistics.qualifying_orders < MINIMUM_HISTORY) return PLATFORM_DEFAULTS
  const minutes = (phase: keyof PhaseMinutes, value: Statistic) => {
    const spread: PhaseSpread = statistics[phase]
    const seconds = spread.samples < MINIMUM_HISTORY ? null : spread[value]
    return seconds === null ? DEFAULT_PHASES[phase] : seconds / 60
  }
  const phases = (value: Statistic): PhaseMinutes => ({
    to_preparation: minutes("to_preparation", value),
    preparation: minutes("preparation", value),
    to_pickup: minutes("to_pickup", value),
  })
  return {
    name: "restaurant_history",
    earliest: phases("median_seconds"),
    latest: phases("p80_seconds"),
  }
}

type Moment = Date | string | null

/** The recorded facts of one Order and its intended Delivery the rule reads. */
export type ArrivalEstimateFacts = {
  state: OrderOperationState
  requested_delivery_at: Moment
  accepted_at: Moment
  preparation_started_at: Moment
  ready_at: Moment
  picked_up_at: Moment
  arrived_at: Moment
  delivery_outcome: TerminalOutcome | null
  trip_duration_s: number | null
}

/**
 * The Customer's Arrival estimate: a window, never a promise, never
 * stored. `unavailable` when the trip has no measured route duration; the
 * read shows `null` as no estimate at all.
 */
export type ArrivalEstimate =
  | {
      status: "estimated"
      earliest: string
      latest: string
      basis: EstimateBasis["name"]
    }
  | {
      status: "unavailable"
      earliest: null
      latest: null
      basis: EstimateBasis["name"]
    }
  | null

/**
 * An instant's reading on the Copenhagen clock, as milliseconds of a
 * clock that never changes offset, so two readings can be compared.
 */
function copenhagenClockMsOf(instant: number) {
  const { year, month, day, hour, minute, second } = copenhagenParts(
    new Date(instant),
  )
  return Date.UTC(year, month - 1, day, hour, minute, second)
}

/**
 * The upper bound, moved in five-minute steps until the window is at least
 * ten minutes wide both in elapsed time and on the Copenhagen clock. The
 * second matters only on the night clocks go back, when 02:55 CEST to 02:05
 * CET is ten minutes but reads backwards: it becomes 02:55 to 03:05 CET.
 */
function widenedUpperBound(earliest: number, latest: number) {
  let upper = Math.max(latest, earliest + MINIMUM_WIDTH_MS)
  while (
    copenhagenClockMsOf(upper) - copenhagenClockMsOf(earliest) <
    MINIMUM_WIDTH_MS
  )
    upper += ROUNDING_MS
  return upper
}

const epochMsOf = (moment: Moment) =>
  moment == null ? null : new Date(moment).getTime()

/** Minutes of the phases still to come after each milestone, in milestone order. */
const remainingMinutesOf = (phases: PhaseMinutes) => [
  phases.to_preparation + phases.preparation + phases.to_pickup,
  phases.preparation + phases.to_pickup,
  phases.to_pickup,
  0,
]

/**
 * The latest recorded of acceptance, preparation started, ready and picked
 * up, by milestone order, and its position in that order. Acceptance is
 * recorded whenever the rule gets this far.
 */
function latestMilestoneOf(facts: ArrivalEstimateFacts) {
  const milestones = [
    facts.accepted_at,
    facts.preparation_started_at,
    facts.ready_at,
    facts.picked_up_at,
  ].map(epochMsOf)
  let position = milestones.length - 1
  while (milestones[position] == null) position -= 1
  return { at: milestones[position]!, position }
}

/**
 * The milestone an Order's estimate counts from, or null when the Order has
 * no estimate at all: before acceptance, for a Scheduled Order, after
 * recorded arrival, or after cancellation or any terminal Delivery outcome.
 */
export function estimateAnchor(facts: ArrivalEstimateFacts) {
  if (
    facts.accepted_at == null ||
    facts.requested_delivery_at != null ||
    facts.arrived_at != null ||
    facts.state === "cancelled" ||
    facts.delivery_outcome != null
  )
    return null
  return latestMilestoneOf(facts)
}

/**
 * The Arrival estimate of an Order at `now` (Arrival estimates spec).
 *
 * The anchor is the latest recorded of acceptance, preparation started,
 * ready and picked up. Each bound is the anchor plus the remaining phases
 * of the basis and the route duration; the lower bound rounds down and the
 * upper bound up to five minutes, and the window is widened to at least ten
 * minutes, in elapsed time and on the Copenhagen clock, by moving its upper
 * bound. Copenhagen's offsets from UTC are whole
 * hours, so five-minute steps of UTC are five-minute steps of the
 * Copenhagen clock, on both sides of a daylight-saving change.
 *
 * The window depends only on recorded milestones and the basis, which the
 * caller takes as of the anchor (#308), so it moves only when one
 * is recorded. `now`, the time of the read, does not move it: it is there
 * for the rules that compare a window with the clock (#309).
 *
 * No estimate (`null`) when `estimateAnchor` finds none.
 */
export function arrivalEstimate(
  facts: ArrivalEstimateFacts,
  _now: Date,
  basis: EstimateBasis,
): ArrivalEstimate {
  const anchor = estimateAnchor(facts)
  if (!anchor) return null
  if (facts.trip_duration_s == null)
    return {
      status: "unavailable",
      earliest: null,
      latest: null,
      basis: basis.name,
    }
  const trip = facts.trip_duration_s * 1000
  const lower =
    anchor.at +
    remainingMinutesOf(basis.earliest)[anchor.position] * MINUTE_MS +
    trip
  const upper =
    anchor.at +
    remainingMinutesOf(basis.latest)[anchor.position] * MINUTE_MS +
    trip
  const earliest = Math.floor(lower / ROUNDING_MS) * ROUNDING_MS
  const latest = widenedUpperBound(
    earliest,
    Math.ceil(upper / ROUNDING_MS) * ROUNDING_MS,
  )
  return {
    status: "estimated",
    earliest: new Date(earliest).toISOString(),
    latest: new Date(latest).toISOString(),
    basis: basis.name,
  }
}
