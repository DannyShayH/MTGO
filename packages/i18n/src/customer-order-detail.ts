import type { Locale } from "./locale.ts"
import { formatText } from "./format.ts"
import { formatOrderTime } from "./orders.ts"

export const CUSTOMER_ORDER_DETAIL_TEXT = {
  da: {
    title: "Ordredetaljer",
    back: "Tilbage til ordrer",
    date: "Bestilt",
    items: "Varer",
    delivery: "Levering",
    contact: "Kontakt",
    total: "I alt",
    delivery_included: "Levering er inkluderet",
    cancellation: "Annulleret ordre",
    refund_heading: "Refusion",
    cancelled_restaurant_rejected:
      "Restauranten kunne ikke lave din ordre og annullerede den {time}.",
    cancelled_acceptance_timeout:
      "Restauranten nåede ikke at acceptere din ordre inden fristen {time}, så den blev annulleret.",
    cancelled_customer_cancelled: "Du annullerede ordren {time}.",
    cancelled_unassigned_timeout:
      "Vi fandt ikke et bud til din ordre inden {time}, så MTOGO annullerede den. Du får hele beløbet tilbage.",
    cancelled_operator_cancelled:
      "MTOGO kunne ikke gennemføre din ordre og annullerede den {time}. Du får hele beløbet tilbage.",
    refund_pending: "Vi er ved at refundere {amount}. Det kan tage et øjeblik.",
    refund_failed:
      "Refusionen af {amount} er ikke gået igennem endnu. Du får stadig pengene tilbage, og MTOGO følger op.",
    refund_succeeded: "{amount} er refunderet til din betalingsmetode.",
    cancelled_operator_cancelled_partial:
      "MTOGO annullerede din ordre {time}. Du får en del af beløbet tilbage.",
    refund_pending_partial:
      "Refunderer {amount} af {paid} – det kan tage et øjeblik.",
    refund_failed_partial:
      "Refusion af {amount} af {paid} er ikke gået igennem endnu. Du får stadig pengene tilbage, og MTOGO følger op.",
    // No closing full stop: a Danish amount already ends in "kr.".
    refund_succeeded_partial: "Refunderet {amount} af {paid}",
    cancel_heading: "Fortryder du?",
    cancel_intro:
      "Restauranten har ikke accepteret ordren endnu. Du kan stadig annullere den og få hele beløbet refunderet.",
    cancel: "Annuller ordren",
    cancel_question:
      "Vil du annullere ordre #{number}? Det kan ikke fortrydes, og hele beløbet bliver refunderet.",
    cancel_confirm: "Ja, annuller ordren",
    cancel_keep: "Behold ordren",
    cancelling: "Annullerer …",
    cancelled_notice: "Ordren er annulleret. Se refusionen herunder.",
    cancel_refused_order_not_awaiting_acceptance:
      "Restauranten har allerede accepteret ordren, så du kan ikke annullere den her. Kontakt MTOGO med ordre #{number}, hvis du vil annullere den.",
    cancel_refused_acceptance_timing_unavailable:
      "Ordren kan ikke annulleres her. Kontakt MTOGO med ordre #{number}, hvis du vil annullere den.",
    cancel_refused_order_changed:
      "Ordren blev ændret samtidig. Her kan du se, hvordan den står nu.",
    cancel_refused_unknown_error:
      "Vi kunne ikke bekræfte annulleringen. Se ordrens status på siden, og prøv igen. En ordre annulleres og refunderes kun én gang.",
    invitation: "Du kan bedømme din ordre",
    invitation_action: "Giv feedback",
    progress_heading: "Ordrens forløb",
    location_heading: "Buddets position",
    location_not_started: "Positionen deles efter afhentning.",
    location_unavailable: "Positionen er ikke tilgængelig endnu.",
    location_fresh: "Buddets seneste position",
    location_stale: "Vi venter på en ny position fra buddet.",
    location_ended: "Positionsdeling er afsluttet.",
    location_updated_heading: "Senest opdateret",
    location_updated_hint: "Kortet opdateres, når buddet deler en ny position.",
    location_accuracy_heading: "Positionens nøjagtighed",
    location_accuracy_hint:
      "Et skøn fra buddets telefon. Et lavere tal betyder en mere præcis position.",
    location_details: "Se GPS-koordinater",
    location_age: "For {seconds} sekunder siden",
    location_distance: "Cirka {distance} km fra dig",
    location_distance_method: "Afstand i luftlinje til leveringsadressen",
    location_distance_unavailable: "Afstanden er ikke tilgængelig",
    location_coordinates: "Koordinater: {latitude}°, {longitude}°.",
    location_coordinates_approximate:
      "Koordinater for midten af det omtrentlige område: {latitude}°, {longitude}°. Buddets præcise position er ukendt.",
    location_accuracy: "Cirka {meters} meter",
    location_accuracy_unknown: "Ikke oplyst",
    map_label: "Kort over buddets senest målte position",
    map_loading: "Indlæser kort…",
    map_failed:
      "Kortet kunne ikke indlæses. Positionens alder og nøjagtighed står nedenfor.",
    map_precise: "Her var buddet ved seneste opdatering.",
    map_approximate:
      "Det markerede område viser en omtrentlig position. En præcis position er ikke tilgængelig.",
    map_stale:
      "Vi venter på en ny position. Kortet og afstanden viser den seneste opdatering.",
    step_placed: "Ordre afgivet",
    step_accepted: "Restauranten har accepteret",
    step_preparing: "Tilberedes",
    step_ready: "Klar til afhentning",
    step_cancelled: "Annulleret",
    step_assigned: "Et bud er fundet",
    step_finding_agent: "Vi finder et bud",
    step_picked_up: "Afhentet",
    step_delivered: "Leveret",
    step_failed: "Leveringen kunne ikke gennemføres",
    step_completed: "Gennemført",
    step_current: "Nu",
    step_upcoming: "Kommer senere",
    now_awaiting_acceptance:
      "Vi venter på, at restauranten accepterer din ordre.",
    now_accepted:
      "Restauranten har accepteret din ordre. Her kan du se, når den går i gang med maden.",
    now_preparing: "Restauranten er i gang med at lave din mad.",
    now_ready: "Maden er klar hos restauranten og venter på at blive hentet.",
    now_cancelled: "Ordren er annulleret.",
    now_delivered: "Din ordre er leveret.",
    now_failed: "Leveringen kunne ikke gennemføres.",
    now_picked_up: "Buddet har afhentet din ordre.",
    state_awaiting_acceptance: "Venter på restauranten",
    state_accepted: "Accepteret",
    state_preparing: "Tilberedes",
    state_ready: "Klar til afhentning",
    state_cancelled: "Annulleret",
    state_delivered: "Leveret",
    state_failed: "Levering afsluttet",
    state_picked_up: "Afhentet",
    arrival_estimate: "Forventet ankomst",
    arrival_estimate_unavailable: "Intet ankomstestimat lige nu",
    arrival_estimate_late: "Det tager længere end forventet",
    progress_updated: "Opdateret {time}",
    progress_updating: "Opdaterer …",
    progress_refresh: "Opdater",
    progress_stale:
      "Vi kunne ikke hente den nyeste status. Sådan stod ordren {time}.",
    progress_unavailable:
      "Vi kan ikke vise ordrens forløb lige nu. Prøv at opdatere om lidt.",
    progress_paused:
      "Siden opdaterer ikke længere af sig selv. Tryk på Opdater for at se den nyeste status.",
    progress_refused:
      "Vi kan ikke længere vise ordrens forløb her. Log ind igen for at se den nyeste status.",
    connection_connecting: "Forbinder til løbende opdateringer …",
    connection_live: "Opdateres løbende",
    connection_fulfilled: "Leveret",
    connection_checking:
      "Løbende opdateringer er afbrudt. Vi tjekker status hvert {seconds}. sekund.",
  },
  en: {
    title: "Order details",
    back: "Back to orders",
    date: "Ordered",
    items: "Items",
    delivery: "Delivery",
    contact: "Contact",
    total: "Total",
    delivery_included: "Delivery included",
    cancellation: "Cancelled Order",
    refund_heading: "Refund",
    cancelled_restaurant_rejected:
      "The Restaurant could not make your Order and cancelled it at {time}.",
    cancelled_acceptance_timeout:
      "The Restaurant did not accept your Order by the deadline at {time}, so it was cancelled.",
    cancelled_customer_cancelled: "You cancelled this Order at {time}.",
    cancelled_unassigned_timeout:
      "We could not find a Delivery agent for your Order by {time}, so MTOGO cancelled it. You will get the full amount back.",
    cancelled_operator_cancelled:
      "MTOGO could not complete your Order and cancelled it at {time}. You will get the full amount back.",
    refund_pending: "We are refunding {amount}. This may take a moment.",
    refund_failed:
      "The refund of {amount} has not gone through yet. You will still get your money back, and MTOGO will follow up.",
    refund_succeeded: "{amount} was refunded to your payment method.",
    cancelled_operator_cancelled_partial:
      "MTOGO cancelled your Order at {time}. You get part of the amount back.",
    refund_pending_partial:
      "Refunding {amount} of {paid}. This may take a moment.",
    refund_failed_partial:
      "Refund of {amount} of {paid} has not gone through yet. You will still get it, and MTOGO will follow up.",
    refund_succeeded_partial: "Refunded {amount} of {paid}.",
    cancel_heading: "Changed your mind?",
    cancel_intro:
      "The Restaurant has not accepted your Order yet. You can still cancel it and get a full refund.",
    cancel: "Cancel Order",
    cancel_question:
      "Cancel Order #{number}? This cannot be undone, and the full amount will be refunded.",
    cancel_confirm: "Yes, cancel Order",
    cancel_keep: "Keep Order",
    cancelling: "Cancelling …",
    cancelled_notice: "Your Order is cancelled. See the refund below.",
    cancel_refused_order_not_awaiting_acceptance:
      "The Restaurant has already accepted your Order, so it cannot be cancelled here. Contact MTOGO with Order #{number} if you want to cancel it.",
    cancel_refused_acceptance_timing_unavailable:
      "This Order cannot be cancelled here. Contact MTOGO with Order #{number} if you want to cancel it.",
    cancel_refused_order_changed:
      "The Order changed at the same time. Here is where it stands now.",
    cancel_refused_unknown_error:
      "We could not confirm the cancellation. Check the Order's status on this page and try again. An Order is only ever cancelled and refunded once.",
    invitation: "You can rate your Order",
    invitation_action: "Give Feedback",
    progress_heading: "Your Order's progress",
    location_heading: "Delivery agent location",
    location_not_started: "Location sharing starts after pickup.",
    location_unavailable: "Location is not available yet.",
    location_fresh: "Your agent’s latest location",
    location_stale: "Waiting for a new location from your agent.",
    location_ended: "Location sharing has ended.",
    location_updated_heading: "Last updated",
    location_updated_hint:
      "The map updates when your agent shares a new location.",
    location_accuracy_heading: "Location accuracy",
    location_accuracy_hint:
      "An estimate from your agent’s phone. A smaller number means a more precise location.",
    location_details: "View GPS coordinates",
    location_age: "{seconds} seconds ago",
    location_distance: "About {distance} km away",
    location_distance_method: "Straight-line distance to your delivery address",
    location_distance_unavailable: "Distance unavailable",
    location_coordinates: "Coordinates: {latitude}°, {longitude}°.",
    location_coordinates_approximate:
      "Coordinates of the centre of the approximate area: {latitude}°, {longitude}°. Your agent's precise location is unknown.",
    location_accuracy: "About {meters} metres",
    location_accuracy_unknown: "Not reported",
    map_label: "Map of the delivery agent's last measured location",
    map_loading: "Loading map…",
    map_failed:
      "The map could not load. The location's age and accuracy are shown below.",
    map_precise: "This is where your agent was at the last update.",
    map_approximate:
      "The highlighted area shows an approximate location. A precise position is unavailable.",
    map_stale:
      "Waiting for a new location. The map and distance show the last update.",
    step_placed: "Order placed",
    step_accepted: "Restaurant accepted",
    step_preparing: "Preparing",
    step_ready: "Ready for pickup",
    step_cancelled: "Cancelled",
    step_assigned: "Delivery agent assigned",
    step_finding_agent: "Finding a Delivery agent",
    step_picked_up: "Picked up",
    step_delivered: "Delivered",
    step_failed: "Delivery could not be completed",
    step_completed: "Done",
    step_current: "Now",
    step_upcoming: "Upcoming",
    now_awaiting_acceptance:
      "We are waiting for the Restaurant to accept your Order.",
    now_accepted:
      "The Restaurant accepted your Order. You will see here when it starts on your food.",
    now_preparing: "The Restaurant is preparing your food.",
    now_ready: "Your food is ready at the Restaurant, waiting to be picked up.",
    now_cancelled: "This Order is cancelled.",
    now_delivered: "Your Order has been delivered.",
    now_failed: "Delivery could not be completed.",
    now_picked_up: "The Delivery agent has picked up your Order.",
    state_awaiting_acceptance: "Waiting for the Restaurant",
    state_accepted: "Accepted",
    state_preparing: "Preparing",
    state_ready: "Ready for pickup",
    state_cancelled: "Cancelled",
    state_delivered: "Delivered",
    state_failed: "Delivery ended",
    state_picked_up: "Picked up",
    arrival_estimate: "Estimated arrival",
    arrival_estimate_unavailable: "No arrival estimate available right now",
    arrival_estimate_late: "Taking longer than estimated",
    progress_updated: "Updated {time}",
    progress_updating: "Updating …",
    progress_refresh: "Refresh",
    progress_stale:
      "We could not get the latest status. This is how your Order stood at {time}.",
    progress_unavailable:
      "We cannot show your Order's progress right now. Try refreshing in a moment.",
    progress_paused:
      "This page no longer updates by itself. Select Refresh to see the latest status.",
    progress_refused:
      "We can no longer show this Order's progress here. Sign in again to see the latest status.",
    connection_connecting: "Connecting to live updates …",
    connection_live: "Live updates on",
    connection_fulfilled: "Fulfilled",
    connection_checking:
      "Live updates are interrupted. We check the status every {seconds} seconds.",
  },
} as const

/** The Arrival estimate in the Customer's tracking read (#307). */
export type ArrivalEstimate =
  | {
      status: "estimated" | "late"
      earliest: string
      latest: string
      basis: string
    }
  | {
      status: "unavailable"
      earliest: null
      latest: null
      basis: string
    }
  | null

/**
 * The line shown beside the timeline for an Arrival estimate (#307): a label
 * and its window on the Copenhagen clock, apart so that the page can make the
 * times stand out; or, without a window, that none is available right now.
 * `null` shows no line: no estimate applies, or the read has none because
 * its Feature flag is off.
 */
export function arrivalEstimateText(
  estimate: ArrivalEstimate | undefined,
  locale: Locale,
): { label: string; window: string | null } | null {
  if (!estimate) return null
  const text = CUSTOMER_ORDER_DETAIL_TEXT[locale]
  if (estimate.status === "late")
    return { label: text.arrival_estimate_late, window: null }
  if (estimate.status === "unavailable")
    return { label: text.arrival_estimate_unavailable, window: null }
  const earliest = formatOrderTime(estimate.earliest, locale)
  const latest = formatOrderTime(estimate.latest, locale)
  return { label: text.arrival_estimate, window: `${earliest}–${latest}` }
}

/**
 * When a timeline step was recorded, on the Copenhagen clock: the time alone
 * on the day of the read (`asOf`), with its date on any other.
 */
export function formatStepTime(at: string, asOf: string, locale: Locale) {
  const date = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    timeZone: "Europe/Copenhagen",
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  const day = date.format(new Date(at))
  const time = formatOrderTime(at, locale)
  return day === date.format(new Date(asOf)) ? time : `${day} ${time}`
}

/** Codes a Customer cancellation can be refused with; `unknown_error` covers the rest (#145). */
export const CUSTOMER_CANCEL_ERROR_CODES = [
  "order_not_awaiting_acceptance",
  "acceptance_timing_unavailable",
  "order_changed",
  "unknown_error",
] as const
export type CustomerCancelErrorCode =
  (typeof CUSTOMER_CANCEL_ERROR_CODES)[number]

/** The known refusal for a backend message, never the backend's own text. */
export const customerCancelErrorCode = (
  value: unknown,
): CustomerCancelErrorCode =>
  CUSTOMER_CANCEL_ERROR_CODES.find((code) => code === value) ?? "unknown_error"

/** The four food stages a Customer follows (#147); delivery belongs to #48. */
export const FOOD_STEPS = ["placed", "accepted", "preparing", "ready"] as const
export type FoodStepKey = (typeof FOOD_STEPS)[number]

/** The recorded facts of the Customer's progress read the timeline needs. */
export type FoodProgressFacts = {
  state:
    "awaiting_acceptance" | "accepted" | "preparing" | "ready" | "cancelled"
  placed_at: string | null
  accepted_at: string | null
  preparation_started_at: string | null
  ready_at: string | null
  cancellation: { effective_at: string } | null
  delivery?: {
    assigned_at: string | null
    picked_up_at: string | null
    delivered_at: string | null
    ended_at: string | null
    outcome: "delivered" | "cancelled" | "failed" | null
  } | null
}

export type FoodStep = {
  key:
    | FoodStepKey
    | "cancelled"
    | "finding_agent"
    | "assigned"
    | "picked_up"
    | "delivered"
    | "failed"
  status: "completed" | "current" | "upcoming"
  /** The recorded time, or null when none was recorded or it is upcoming. */
  at: string | null
}

const REACHED_BY_STATE = {
  awaiting_acceptance: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
} as const

type MilestoneTimes = Record<FoodStepKey, string | null>
type DeliveryFacts = NonNullable<FoodProgressFacts["delivery"]>

/** A milestone as a completed step, or no step when it was never recorded. */
const recordedStep = (
  key: FoodStep["key"],
  at: string | null | undefined,
): FoodStep[] => (at ? [{ key, status: "completed", at }] : [])

/** A delivery milestone still ahead of the Order, or completed. */
const deliveryStep = (key: FoodStep["key"], at: string | null): FoodStep => ({
  key,
  status: at ? "completed" : "upcoming",
  at,
})

/** The step that ends the timeline of an Order that goes no further. */
const endingStepKey = (facts: FoodProgressFacts) => {
  const outcome = facts.delivery?.outcome
  if (facts.state === "cancelled" || outcome === "cancelled") return "cancelled"
  return outcome === "delivered" ? "delivered" : "failed"
}

/** An ended Order: the milestones it reached, then how it ended. */
const endedSteps = (
  facts: FoodProgressFacts,
  times: MilestoneTimes,
): FoodStep[] => {
  // Placement is a fact of every Order; later stages only when recorded.
  const reachedStages = FOOD_STEPS.filter(
    (key, index) => index === 0 || times[key] !== null,
  )
  // The ending is over, so it is done; no stage is still current.
  return [
    ...reachedStages.map((key) => ({
      key,
      status: "completed" as const,
      at: times[key],
    })),
    ...recordedStep("assigned", facts.delivery?.assigned_at),
    ...recordedStep("picked_up", facts.delivery?.picked_up_at),
    {
      key: endingStepKey(facts),
      status: "completed",
      at: facts.cancellation?.effective_at ?? facts.delivery?.ended_at ?? null,
    },
  ]
}

/** Food that was picked up has no step left in progress. */
const foodStepStatus = (
  index: number,
  reached: number,
  isPickedUp: boolean,
): FoodStep["status"] => {
  if (index > reached) return "upcoming"
  return index < reached || isPickedUp ? "completed" : "current"
}

/** The delivery's steps while it is still under way. */
const deliverySteps = (delivery: DeliveryFacts): FoodStep[] => [
  delivery.assigned_at
    ? deliveryStep("assigned", delivery.assigned_at)
    : { key: "finding_agent", status: "current", at: null },
  deliveryStep("picked_up", delivery.picked_up_at),
  deliveryStep("delivered", delivery.delivered_at),
]

/**
 * The Order timeline's food steps from recorded facts only (#147). The step
 * the Order has reached is current, earlier ones completed and later ones
 * upcoming without a time. A cancelled Order keeps the milestones it really
 * reached and ends in a completed cancellation; the stages it never reached
 * are left out instead of being shown as still to come or falsely completed.
 */
export const foodProgressSteps = (facts: FoodProgressFacts): FoodStep[] => {
  const times: MilestoneTimes = {
    placed: facts.placed_at,
    accepted: facts.accepted_at,
    preparing: facts.preparation_started_at,
    ready: facts.ready_at,
  }
  if (facts.state === "cancelled" || facts.delivery?.outcome)
    return endedSteps(facts, times)

  const reached = REACHED_BY_STATE[facts.state]
  const isPickedUp = Boolean(facts.delivery?.picked_up_at)
  const food = FOOD_STEPS.map((key, index) => ({
    key,
    status: foodStepStatus(index, reached, isPickedUp),
    at: index <= reached ? times[key] : null,
  }))
  return facts.delivery ? [...food, ...deliverySteps(facts.delivery)] : food
}
