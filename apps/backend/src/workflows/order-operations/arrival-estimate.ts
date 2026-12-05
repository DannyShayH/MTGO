import type { TerminalOutcome } from "../../modules/delivery/models/intended-delivery"
import type { OrderOperationState } from "../../modules/order-operation/models/order-operation"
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
 * `latest` ones. Platform defaults use the same times for both; #308 adds a
 * Restaurant-history basis with medians and 80th percentiles.
 */
export type EstimateBasis = {
  name: "platform_defaults"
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
 * The window depends only on recorded milestones, so it moves only when one
 * is recorded. `now`, the time of the read, does not move it: it is there
 * for the rules that compare a window with the clock (#309).
 *
 * No estimate (`null`) before acceptance, for a Scheduled Order, after
 * recorded arrival, or after cancellation or any terminal Delivery outcome.
 */
export function arrivalEstimate(
  facts: ArrivalEstimateFacts,
  _now: Date,
  basis: EstimateBasis,
): ArrivalEstimate {
  if (
    facts.accepted_at == null ||
    facts.requested_delivery_at != null ||
    facts.arrived_at != null ||
    facts.state === "cancelled" ||
    facts.delivery_outcome != null
  )
    return null
  if (facts.trip_duration_s == null)
    return {
      status: "unavailable",
      earliest: null,
      latest: null,
      basis: basis.name,
    }
  const anchor = latestMilestoneOf(facts)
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
