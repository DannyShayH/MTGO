// No Node built-ins and no Winston: Edge code builds records from this too.
const { requestId } = require("./request-id.cjs")

const events = {
  "auth.sign_in.succeeded": ["info", "Partner sign-in succeeded"],
  "auth.sign_in.failed": ["warn", "Partner sign-in failed"],
  "auth.session.ended": ["info", "Partner session ended"],
  "access.denied": ["warn", "Access denied"],
  "input.rejected": ["info", "Input rejected"],
  "upstream.request.failed": ["info", "Upstream request failed"],
  "request.failed": ["error", "Request failed"],
  pickup_location_missing: ["error", "Restaurant pickup location is missing"],
  "refund.attempted": ["info", "Refund attempted"],
  "menu.read.slow": ["warn", "Slow Customer menu read"],
  "monitoring.exporter.unavailable": [
    "warn",
    "Metrics exporter unavailable; the app continues",
  ],
  "monitoring.demo_read.succeeded": [
    "info",
    "Disposable backend product read completed",
  ],
  "order.placed": ["info", "Order placed"],
  "order.accepted": ["info", "Order accepted"],
  "order.preparation_started": ["info", "Order preparation started"],
  "order.ready": ["info", "Order ready"],
  "order.cancelled": ["info", "Order cancelled"],
  "delivery.assigned": ["info", "Delivery assigned"],
  "delivery.picked_up": ["info", "Delivery picked up"],
  "delivery.handed_over": ["info", "Delivery handed over"],
}

/** Business milestones (#247): they never carry a Customer's ID. */
const isMilestone = (event) => /^(?:order|delivery)\./.test(event)

/** `order.cancelled` only: why, never the free-text reason. */
const CANCELLATION_CATEGORIES = [
  "restaurant_rejected",
  "acceptance_timeout",
  "customer_cancelled",
  "unassigned_timeout",
  "operator_cancelled",
]

/**
 * `menu.read.slow` only: part times in whole milliseconds and dish counts,
 * each a whole number from 0 up to a day's milliseconds.
 */
const MENU_READ_FIELDS = [
  "whole_read_ms",
  "restaurant_ms",
  "dish_prices_ms",
  "photos_ms",
  "photo_urls_ms",
  "food_information_ms",
  "food_rating_ms",
  "dishes",
  "photos",
]
const MAX_MENU_READ_VALUE = 86_400_000

/**
 * A refusal's stable code (#252), such as `checkout_review_incomplete`:
 * lower-case words joined by underscores, so free text never fits.
 */
const REFUSAL_CODE = /^[a-z][a-z0-9_]{1,63}$/

/** A refund attempt's outcome class, never the provider's own words. */
const REFUND_ATTEMPT_OUTCOMES = ["succeeded", "failed", "in_progress"]

const ENVIRONMENTS = ["development", "test", "production", "staging"]
const HTTP_METHODS = [
  "GET",
  "POST",
  "DELETE",
  "PUT",
  "PATCH",
  "HEAD",
  "OPTIONS",
]

function statusInRange(status, minimum) {
  return Number.isInteger(status) && status >= minimum && status <= 599
    ? status
    : undefined
}

/** Deliberately discard messages, stacks, causes and custom error properties. */
function safeError(error) {
  const type =
    error instanceof TypeError
      ? "TypeError"
      : error instanceof RangeError
        ? "RangeError"
        : "Error"
  return { type }
}

/** An upstream's expected 4xx answer is information; the rest needs attention. */
function levelOf(event, status) {
  const [defaultLevel] = events[event]
  if (event !== "upstream.request.failed") return defaultLevel
  return status >= 400 && status < 500 ? defaultLevel : "warn"
}

/** Who and what the record is about, as opaque references only. */
function referenceFields(event, fields) {
  const names =
    isMilestone(event) && fields.actor_type === "customer"
      ? ["actor_type", "restaurant_id", "order_id"]
      : ["actor_type", "actor_id", "restaurant_id", "order_id"]
  const isReference = (value) =>
    typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value)
  return pickFields(fields, names, isReference)
}

/** The named fields whose value is allowed, in the order of `names`. */
function pickFields(fields, names, isAllowed) {
  return Object.fromEntries(
    names
      .filter((name) => isAllowed(fields[name]))
      .map((name) => [name, fields[name]]),
  )
}

const isRoutePattern = (value) =>
  typeof value === "string" && /^\/[A-Za-z0-9/_:*.-]{0,127}$/.test(value)
const isMethod = (value) => HTTP_METHODS.includes(value)
const isMenuReadValue = (value) =>
  Number.isInteger(value) && value >= 0 && value <= MAX_MENU_READ_VALUE
const isRefusalCode = (value) =>
  typeof value === "string" && REFUSAL_CODE.test(value)

/** The fields only this event may carry. */
function eventFields(event, fields) {
  switch (event) {
    case "refund.attempted":
      return pickFields(fields, ["outcome"], (value) =>
        REFUND_ATTEMPT_OUTCOMES.includes(value),
      )
    case "order.cancelled":
      return pickFields(fields, ["category"], (value) =>
        CANCELLATION_CATEGORIES.includes(value),
      )
    case "menu.read.slow":
      return pickFields(fields, MENU_READ_FIELDS, isMenuReadValue)
    case "input.rejected":
      return pickFields(fields, ["code"], isRefusalCode)
    case "request.failed":
      return { err: safeError(fields.err) }
    default:
      return {}
  }
}

function createLogRecord(
  service,
  event,
  fields = {},
  env = process.env.NODE_ENV,
) {
  if (!Object.hasOwn(events, event))
    throw new Error("Unknown application log event")
  const status = statusInRange(fields.status, 100)
  return {
    time: new Date().toISOString(),
    level: levelOf(event, status),
    service,
    env: ENVIRONMENTS.includes(env) ? env : "development",
    event,
    msg: events[event][1],
    ...(fields.request_id !== undefined && {
      request_id: requestId(fields.request_id),
    }),
    ...(status && { status }),
    ...referenceFields(event, fields),
    ...pickFields(fields, ["route"], isRoutePattern),
    ...pickFields(fields, ["method"], isMethod),
    ...eventFields(event, fields),
  }
}

/** The event vocabulary, for consumers that must recognize these records. */
const logEvents = Object.freeze(Object.keys(events))

module.exports = { logEvents, createLogRecord, safeError, statusInRange }
