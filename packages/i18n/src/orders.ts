import type { Locale } from "./locale.ts"

type OrderText = Record<
  | "title"
  | "intro"
  | "views"
  | "view_awaiting"
  | "view_active"
  | "view_history"
  | "empty_awaiting"
  | "empty_active"
  | "empty_history"
  | "unavailable"
  | "retry_hint"
  | "retry"
  | "refresh"
  | "loading"
  | "reference"
  | "placed"
  | "accept_by"
  | "window_elapsed"
  | "deadline_was"
  | "timing_unavailable"
  | "timing_unavailable_hint"
  | "state_awaiting_acceptance"
  | "state_accepted"
  | "state_preparing"
  | "state_ready"
  | "state_cancelled"
  | "items"
  | "dish"
  | "item_count"
  | "quantity"
  | "unit_price"
  | "line_total"
  | "total"
  | "open_order"
  | "back"
  | "not_found"
  | "not_found_hint"
  | "pages"
  | "previous"
  | "next"
  | "page_of"
  | "checked_at"
  | "allergens"
  | "allergens_unknown"
  | "allergens_contains"
  | "allergens_may_contain"
  | "allergens_none"
  | "food_labels"
  | "label_yes"
  | "label_no"
  | "label_unknown"
  | "facts_unavailable"
  | "retained_title"
  | "accept"
  | "accepting"
  | "accept_hint"
  | "accepted_notice"
  | "accepted_at"
  | "start_preparation"
  | "starting_preparation"
  | "start_preparation_hint"
  | "preparation_started_notice"
  | "preparation_started_at"
  | "ready"
  | "marking_ready"
  | "ready_hint"
  | "ready_notice"
  | "ready_at"
  | "refreshed_hint"
  | "connection_connecting"
  | "connection_live"
  | "connection_reconnecting"
  | "connection_fallback"
  | "connection_offline"
  | "try_again"
  | "reject"
  | "reject_intro"
  | "reject_reason"
  | "reject_reason_hint"
  | "reject_reason_count"
  | "reject_confirm"
  | "rejecting"
  | "reject_keep"
  | "reject_unknown"
  | "rejected_notice"
  | "cancellation"
  | "cancelled_restaurant_rejected"
  | "cancelled_acceptance_timeout"
  | "cancelled_customer_cancelled"
  | "cancelled_unassigned_timeout"
  | "cancelled_operator_cancelled"
  | "food_credit_mtogo"
  | "cancellation_note"
  | "refund"
  | "refund_pending"
  | "refund_failed"
  | "refund_succeeded"
  | "refund_none"
  | "operator_boundary"
  | "refund_short_pending"
  | "refund_short_failed"
  | "refund_short_succeeded"
  | "arrival_one"
  | "arrival_many"
  | "arrival_more"
  | "awaiting_count"
  | "showing"
  | "arrival_hint"
  | "arrival_view"
  | "arrival_dismiss"
  | "arrival_new"
  | "sound_label"
  | "sound_blocked"
  | "sound_armed"
  | "filters"
  | "search_label"
  | "search_placeholder"
  | "search_invalid"
  | "period"
  | "period_all"
  | "period_today"
  | "period_yesterday"
  | "period_7d"
  | "period_30d"
  | "period_custom"
  | "date_from"
  | "date_to"
  | "date_range_invalid"
  | "reason"
  | "reason_all"
  | "reason_restaurant_rejected"
  | "reason_acceptance_timeout"
  | "reason_customer_cancelled"
  | "reason_unassigned_timeout"
  | "reason_operator_cancelled"
  | "clear_filters"
  | "empty_filtered"
  | "timeline"
  | "cancelled_on"
  | "next_pickup"
  | "next_on_its_way"
  | "status_picked_up"
  | "picked_up_at"
  | "outcome_delivered"
  | "outcome_not_delivered"
  | "delivered_at"
  | "not_delivered_at",
  string
>

/** The partner Orders workspace (#140). Order references are `#{display_id}`. */
export const ORDER_TEXT: Record<Locale, OrderText> = {
  da: {
    title: "Ordrer",
    intro:
      "Betalte ordrer til din restaurant. De ordrer, der skal accepteres først, står øverst.",
    views: "Ordrevisninger",
    view_awaiting: "Afventer accept",
    view_active: "I gang",
    view_history: "Historik",
    empty_awaiting: "Ingen ordrer afventer accept lige nu.",
    empty_active: "Ingen accepterede ordrer er i gang.",
    empty_history: "Ingen afsluttede ordrer endnu.",
    unavailable: "Ordrerne kunne ikke hentes",
    retry_hint: "Prøv igen om lidt. Dine ordrer er ikke ændret.",
    retry: "Prøv igen",
    refresh: "Opdater",
    loading: "Henter ordrer…",
    reference: "Ordre #{number}",
    placed: "Afgivet {time}",
    accept_by: "Accepter senest {time}",
    window_elapsed: "Fristen for accept udløb {time}",
    deadline_was: "Frist for accept: {time}",
    timing_unavailable: "Tidspunkt ukendt",
    timing_unavailable_hint:
      "Ordren blev afgivet, før tidspunkter blev registreret. Der vises ingen frist.",
    state_awaiting_acceptance: "Afventer accept",
    state_accepted: "Accepteret",
    state_preparing: "Tilberedes",
    state_ready: "Klar til afhentning",
    state_cancelled: "Annulleret",
    items: "Retter",
    dish: "Ret",
    item_count: "{count} stk.",
    quantity: "Antal",
    unit_price: "Stykpris",
    line_total: "I alt",
    total: "Ordretotal inkl. moms",
    open_order: "Se ordre #{number}",
    back: "Tilbage til ordrer",
    not_found: "Ordren findes ikke",
    not_found_hint:
      "Den hører ikke til din restaurant, eller linket er forkert.",
    pages: "Sider",
    previous: "Forrige",
    next: "Næste",
    page_of: "Side {page} af {pages}",
    checked_at: "Hentet {time}",
    allergens: "Allergener",
    allergens_unknown: "Allergener: ukendt. Ukendt betyder aldrig allergenfri.",
    allergens_contains: "Indeholder",
    allergens_may_contain: "Kan indeholde",
    allergens_none: "Ingen allergener deklareret",
    food_labels: "Øvrige madoplysninger",
    label_yes: "ja",
    label_no: "nej",
    label_unknown: "ukendt",
    retained_title: "{name} (engelsk navn)",
    facts_unavailable:
      "Dansk navn og madoplysninger blev ikke gemt, da ordren blev afgivet. Tjek med en MTOGO-operatør, hvis du er i tvivl.",
    accept: "Accepter ordre",
    accepting: "Accepterer…",
    accept_hint:
      "Når I accepterer, lover I at lave maden. Tilberedning registreres bagefter for sig.",
    accepted_notice: "Ordre #{number} er accepteret.",
    accepted_at: "Accepteret {time}",
    start_preparation: "Start tilberedning",
    starting_preparation: "Starter tilberedning…",
    start_preparation_hint:
      "Registrér, når køkkenet går i gang. Det kræver ikke, at der er fundet et bud.",
    preparation_started_notice: "Tilberedning af ordre #{number} er startet.",
    preparation_started_at: "Tilberedning startet {time}",
    ready: "Klar til afhentning",
    marking_ready: "Registrerer…",
    ready_hint:
      "Registrér, når maden er klar. Det betyder ikke, at den er hentet eller leveret.",
    ready_notice: "Maden til ordre #{number} er klar til afhentning.",
    ready_at: "Klar {time}",
    refreshed_hint: "Ordren er hentet igen og viser nu, hvordan den står.",
    connection_connecting: "Opretter forbindelse …",
    connection_live: "Live: nye ordrer vises automatisk",
    connection_reconnecting: "Forbindelsen blev afbrudt. Forbinder igen …",
    connection_fallback:
      "Live-opdatering er ikke tilgængelig. Ordrerne hentes automatisk hvert {seconds}. sekund.",
    connection_offline:
      "Ingen forbindelse. Ordrerne er måske ikke aktuelle. Prøver igen automatisk.",
    try_again: "Prøv igen",
    reject: "Afvis ordre",
    reject_intro:
      "Afvis kun, hvis I ikke kan lave maden. Ordren annulleres, og kunden får automatisk hele beløbet tilbage.",
    reject_reason: "Begrundelse (valgfri)",
    reject_reason_hint:
      "Kun for jeres restaurant og MTOGO. Kunden ser den ikke.",
    reject_reason_count: "{count} af {max} tegn",
    reject_confirm: "Afvis og refunder",
    rejecting: "Afviser…",
    reject_keep: "Behold ordren",
    reject_unknown:
      "Vi ved ikke, om ordren blev afvist. Se ordrens status, og prøv igen. En ordre annulleres og refunderes kun én gang.",
    rejected_notice: "Ordre #{number} er afvist og annulleret.",
    cancellation: "Annullering og refusion",
    cancelled_restaurant_rejected: "Afvist af jeres restaurant {time}",
    cancelled_acceptance_timeout:
      "Annulleret automatisk, fordi fristen for accept udløb {time} (registreret {processed})",
    cancelled_customer_cancelled: "Annulleret af kunden {time}",
    cancelled_unassigned_timeout:
      "Annulleret automatisk, fordi intet bud tog leveringen inden {time} (registreret {processed})",
    cancelled_operator_cancelled: "Annulleret af MTOGO {time}",
    food_credit_mtogo:
      "MTOGO godskriver jeres restaurant {amount} ekskl. moms for den tilberedte mad. Der trækkes ingen kommission.",
    cancellation_note: "Jeres begrundelse",
    refund: "Refusion",
    refund_pending: "Refusion af {amount} til kunden er i gang.",
    refund_failed:
      "Refusionen af {amount} mislykkedes. Beløbet skyldes stadig kunden, og MTOGO følger op.",
    refund_succeeded: "{amount} er refunderet til kunden.",
    refund_none: "Der var ingen betaling at refundere.",
    refund_short_pending: "Refusion i gang",
    refund_short_failed: "Refusion mislykkedes – skyldes stadig",
    refund_short_succeeded: "Refunderet",
    arrival_one: "Ny ordre #{number} venter på accept",
    arrival_many: "{count} nye ordrer venter på accept: {numbers}",
    arrival_more: "{numbers} og {more} flere",
    awaiting_count: "{count} afventer accept",
    showing: "{from}–{to} af {count}",
    arrival_hint:
      "Husk acceptfristen. At skjule beskeden accepterer ikke ordren.",
    arrival_view: "Se ordrer, der afventer accept",
    arrival_dismiss: "Skjul besked",
    arrival_new: "Ny",
    sound_label: "Lyd ved nye ordrer",
    sound_blocked:
      "Browseren tillod ikke lyd. Nye ordrer vises stadig på skærmen.",
    sound_armed:
      "Lyden er slået til. Klik eller tryk et sted på siden, så browseren tillader den.",
    filters: "Find ordrer",
    search_label: "Ordrenummer",
    search_placeholder: "Søg på ordrenummer, fx 1042",
    search_invalid: "Skriv kun ordrenummeret, fx 1042.",
    period: "Periode",
    period_all: "Hele perioden",
    period_today: "I dag",
    period_yesterday: "I går",
    period_7d: "Seneste 7 dage",
    period_30d: "Seneste 30 dage",
    period_custom: "Vælg datoer",
    date_from: "Fra",
    date_to: "Til og med",
    date_range_invalid:
      "Slutdatoen skal være samme dag som eller efter startdatoen.",
    reason: "Udfald",
    reason_all: "Alle udfald",
    reason_restaurant_rejected: "Afvist af jer",
    reason_acceptance_timeout: "Ikke accepteret i tide",
    reason_customer_cancelled: "Annulleret af kunden",
    reason_unassigned_timeout: "Intet bud fundet",
    reason_operator_cancelled: "Annulleret af MTOGO",
    clear_filters: "Ryd filtre",
    empty_filtered: "Ingen ordrer matcher dine filtre.",
    timeline: "Forløb",
    cancelled_on: "Annulleret {time}",
    next_pickup: "Næste skridt: buddet henter maden",
    next_on_its_way: "På vej til kunden",
    status_picked_up: "Hentet af buddet",
    picked_up_at: "Hentet af buddet {time}",
    outcome_delivered: "Leveret",
    outcome_not_delivered: "Ikke leveret",
    delivered_at: "Leveret {time}",
    not_delivered_at: "Ikke leveret {time}",
    operator_boundary:
      "Kan I ikke lave maden alligevel? Kontakt MTOGO med ordre #{number}. En accepteret ordre kan kun annulleres af MTOGO.",
  },
  en: {
    title: "Orders",
    intro:
      "Paid Orders for your Restaurant. Orders to accept soonest are at the top.",
    views: "Order views",
    view_awaiting: "Awaiting acceptance",
    view_active: "In progress",
    view_history: "History",
    empty_awaiting: "No Orders are awaiting acceptance right now.",
    empty_active: "No accepted Orders are in progress.",
    empty_history: "No finished Orders yet.",
    unavailable: "Orders could not be loaded",
    retry_hint: "Try again shortly. Your Orders have not changed.",
    retry: "Try again",
    refresh: "Refresh",
    loading: "Loading Orders…",
    reference: "Order #{number}",
    placed: "Placed {time}",
    accept_by: "Accept by {time}",
    window_elapsed: "Acceptance window ended {time}",
    deadline_was: "Acceptance deadline: {time}",
    timing_unavailable: "Timing unknown",
    timing_unavailable_hint:
      "This Order was placed before times were recorded. No deadline is shown.",
    state_awaiting_acceptance: "Awaiting acceptance",
    state_accepted: "Accepted",
    state_preparing: "Preparing",
    state_ready: "Ready for pickup",
    state_cancelled: "Cancelled",
    items: "Dishes",
    dish: "Dish",
    item_count: "{count}×",
    quantity: "Quantity",
    unit_price: "Unit price",
    line_total: "Total",
    total: "Order total incl. VAT",
    open_order: "View Order #{number}",
    back: "Back to Orders",
    not_found: "Order not found",
    not_found_hint:
      "It does not belong to your Restaurant, or the link is wrong.",
    pages: "Pages",
    previous: "Previous",
    next: "Next",
    page_of: "Page {page} of {pages}",
    checked_at: "Loaded {time}",
    allergens: "Allergens",
    allergens_unknown: "Allergens: unknown. Unknown never means allergen-free.",
    allergens_contains: "Contains",
    allergens_may_contain: "May contain",
    allergens_none: "No allergens declared",
    food_labels: "Additional food information",
    label_yes: "yes",
    label_no: "no",
    label_unknown: "unknown",
    retained_title: "{name}",
    facts_unavailable:
      "Danish name and food information were not recorded when this Order was placed. Check with an MTOGO operator if in doubt.",
    accept: "Accept Order",
    accepting: "Accepting…",
    accept_hint:
      "Accepting commits you to making the food. Preparation is recorded separately afterwards.",
    accepted_notice: "Order #{number} is accepted.",
    accepted_at: "Accepted {time}",
    start_preparation: "Start preparing",
    starting_preparation: "Starting preparation…",
    start_preparation_hint:
      "Record when the kitchen starts cooking. No Delivery agent needs to be found first.",
    preparation_started_notice: "Preparation of Order #{number} has started.",
    preparation_started_at: "Preparation started {time}",
    ready: "Ready for pickup",
    marking_ready: "Recording…",
    ready_hint:
      "Record when the food is ready. It does not mean the food was picked up or delivered.",
    ready_notice: "The food for Order #{number} is ready for pickup.",
    ready_at: "Ready {time}",
    refreshed_hint: "The Order was loaded again and now shows where it stands.",
    connection_connecting: "Connecting …",
    connection_live: "Live: new Orders appear automatically",
    connection_reconnecting: "Connection lost. Reconnecting …",
    connection_fallback:
      "Live updates are unavailable. Orders are reloaded every {seconds} seconds.",
    connection_offline:
      "No connection. Orders may be out of date. Retrying automatically.",
    try_again: "Try again",
    reject: "Reject Order",
    reject_intro:
      "Reject only if you cannot make the food. The Order is cancelled and the Customer is refunded in full automatically.",
    reject_reason: "Reason (optional)",
    reject_reason_hint:
      "Only for your Restaurant and MTOGO. The Customer does not see it.",
    reject_reason_count: "{count} of {max} characters",
    reject_confirm: "Reject and refund",
    rejecting: "Rejecting…",
    reject_keep: "Keep Order",
    reject_unknown:
      "We could not confirm whether the Order was rejected. Check its status and try again. An Order is only ever cancelled and refunded once.",
    rejected_notice: "Order #{number} is rejected and cancelled.",
    cancellation: "Cancellation and refund",
    cancelled_restaurant_rejected: "Rejected by your Restaurant at {time}",
    cancelled_acceptance_timeout:
      "Cancelled automatically because the acceptance deadline passed at {time} (recorded {processed})",
    cancelled_customer_cancelled: "Cancelled by the Customer at {time}",
    cancelled_unassigned_timeout:
      "Cancelled automatically because no Delivery agent took the delivery by {time} (recorded {processed})",
    cancelled_operator_cancelled: "Cancelled by MTOGO at {time}",
    food_credit_mtogo:
      "MTOGO credits your Restaurant {amount} excluding VAT for the prepared food. No commission is charged.",
    cancellation_note: "Your reason",
    refund: "Refund",
    refund_pending: "Refund of {amount} to the Customer is in progress.",
    refund_failed:
      "The refund of {amount} failed. It is still owed to the Customer, and MTOGO will follow up.",
    refund_succeeded: "{amount} was refunded to the Customer.",
    refund_none: "There was no payment to refund.",
    refund_short_pending: "Refund in progress",
    refund_short_failed: "Refund failed – still owed",
    refund_short_succeeded: "Refunded",
    arrival_one: "New Order #{number} is awaiting acceptance",
    arrival_many: "{count} new Orders are awaiting acceptance: {numbers}",
    arrival_more: "{numbers} and {more} more",
    awaiting_count: "{count} awaiting acceptance",
    showing: "{from}–{to} of {count}",
    arrival_hint:
      "Mind the acceptance deadline. Hiding this alert does not accept the Order.",
    arrival_view: "View awaiting Orders",
    arrival_dismiss: "Hide alert",
    arrival_new: "New",
    sound_label: "Sound for new Orders",
    sound_blocked:
      "The browser did not allow sound. New Orders are still shown on screen.",
    sound_armed:
      "Sound is on. Click or tap anywhere on the page so the browser allows it.",
    filters: "Find Orders",
    search_label: "Order number",
    search_placeholder: "Search by Order number, e.g. 1042",
    search_invalid: "Enter the Order number only, e.g. 1042.",
    period: "Period",
    period_all: "All time",
    period_today: "Today",
    period_yesterday: "Yesterday",
    period_7d: "Last 7 days",
    period_30d: "Last 30 days",
    period_custom: "Choose dates",
    date_from: "From",
    date_to: "To (inclusive)",
    date_range_invalid: "The end date must be on or after the start date.",
    reason: "Outcome",
    reason_all: "All outcomes",
    reason_restaurant_rejected: "Rejected by you",
    reason_acceptance_timeout: "Not accepted in time",
    reason_customer_cancelled: "Cancelled by the Customer",
    reason_unassigned_timeout: "No Delivery agent found",
    reason_operator_cancelled: "Cancelled by MTOGO",
    clear_filters: "Clear filters",
    empty_filtered: "No Orders match your filters.",
    timeline: "Timeline",
    cancelled_on: "Cancelled {time}",
    next_pickup: "Next: the Delivery agent collects the food",
    next_on_its_way: "On its way to the Customer",
    status_picked_up: "Collected by the agent",
    picked_up_at: "Collected by the agent {time}",
    outcome_delivered: "Delivered",
    outcome_not_delivered: "Not delivered",
    delivered_at: "Delivered {time}",
    not_delivered_at: "Not delivered {time}",
    operator_boundary:
      "Can you no longer make the food? Contact MTOGO with Order #{number}. Only MTOGO can cancel an accepted Order.",
  },
}

/** Codes an Order action can be refused with; `unknown_error` covers the rest. */
export const ORDER_ACTION_ERROR_CODES = [
  "acceptance_window_elapsed",
  "acceptance_timing_unavailable",
  "order_not_awaiting_acceptance",
  "order_not_accepted",
  "preparation_not_started",
  "order_cancelled",
  "order_changed",
  "order_not_found",
  "unknown_error",
] as const
export type OrderActionErrorCode = (typeof ORDER_ACTION_ERROR_CODES)[number]

export function isOrderActionErrorCode(
  value: unknown,
): value is OrderActionErrorCode {
  return ORDER_ACTION_ERROR_CODES.some((code) => code === value)
}

export const ORDER_ACTION_ERRORS: Record<
  Locale,
  Record<OrderActionErrorCode, string>
> = {
  da: {
    acceptance_window_elapsed:
      "Fristen for accept er udløbet, så ordren kan ikke længere accepteres.",
    acceptance_timing_unavailable:
      "Ordren har ingen registreret frist og kan ikke accepteres her. Kontakt MTOGO med ordrenummeret.",
    order_not_awaiting_acceptance: "Ordren afventer ikke længere accept.",
    order_not_accepted:
      "Ordren er ikke accepteret endnu, så tilberedning kan ikke registreres.",
    preparation_not_started:
      "Start tilberedningen først. Maden kan først være klar, når tilberedningen er startet.",
    order_cancelled: "Ordren er annulleret og skal ikke tilberedes.",
    order_changed: "Ordren blev ændret samtidig. Se, hvordan den står nu.",
    order_not_found: "Ordren findes ikke for din restaurant.",
    unknown_error:
      "Vi ved ikke, om handlingen blev registreret. Se ordrens status, og prøv igen. Hvert trin registreres kun én gang.",
  },
  en: {
    acceptance_window_elapsed:
      "The acceptance deadline has passed, so this Order can no longer be accepted.",
    acceptance_timing_unavailable:
      "This Order has no recorded deadline and cannot be accepted here. Contact MTOGO with the Order number.",
    order_not_awaiting_acceptance:
      "This Order is no longer awaiting acceptance.",
    order_not_accepted:
      "This Order is not accepted yet, so preparation cannot be recorded.",
    preparation_not_started:
      "Start preparing first. Food can only be ready once preparation has started.",
    order_cancelled: "This Order is cancelled and should not be prepared.",
    order_changed:
      "The Order changed at the same time. Check where it stands now.",
    order_not_found: "This Order was not found for your Restaurant.",
    unknown_error:
      "We could not confirm whether the action was recorded. Check the Order's status and try again. Each step is only ever recorded once.",
  },
}

const TIME_FORMATS: Record<Locale, Intl.DateTimeFormat> = {
  da: new Intl.DateTimeFormat("da-DK", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
}

/**
 * An Order's times are written hours:minutes in both languages ("18:35"), as
 * the agreed Arrival estimate copy has them (#307), so every time on a page
 * looks the same. Danish Intl formatting alone would give "18.35".
 */
const withClockColon = (format: Intl.DateTimeFormat, iso: string) =>
  format
    .formatToParts(new Date(iso))
    .map((part, index, parts) =>
      part.type === "literal" &&
      parts[index - 1]?.type === "hour" &&
      parts[index + 1]?.type === "minute"
        ? ":"
        : part.value,
    )
    .join("")

/** A backend timestamp on the Restaurant's clock, whatever the server's time zone. */
export const formatOrderTime = (iso: string, locale: Locale) =>
  withClockColon(TIME_FORMATS[locale], iso)

const DATE_TIME_FORMATS: Record<Locale, Intl.DateTimeFormat> = {
  da: new Intl.DateTimeFormat("da-DK", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
}

/** Date and time on the Restaurant's clock, for Orders that may be days old. */
export const formatOrderDateTime = (iso: string, locale: Locale) =>
  withClockColon(DATE_TIME_FORMATS[locale], iso)

const DAY_TIME_FORMATS: Record<Locale, Intl.DateTimeFormat> = {
  da: new Intl.DateTimeFormat("da-DK", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
  en: new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Copenhagen",
  }),
}

/** Day, month and time on the Copenhagen clock, for when a cancellation took effect. */
export const formatOrderDayTime = (iso: string, locale: Locale) =>
  withClockColon(DAY_TIME_FORMATS[locale], iso)

const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "Europe/Copenhagen",
})

/** Whether two times fall on the same Copenhagen calendar day. */
export const isSameOrderDay = (a: string, b: string) =>
  DAY_FORMAT.format(new Date(a)) === DAY_FORMAT.format(new Date(b))
