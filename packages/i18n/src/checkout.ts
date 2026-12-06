import type { Locale } from "./locale.ts"

export const CHECKOUT_REVIEW_VERSION = 2 as const
export const CHECKOUT_REVIEW_METADATA_KEY = "mtogo_checkout_review" as const

export type ReviewedCheckoutAddress = {
  first_name: string
  last_name: string
  company: string
  address_1: string
  address_2: string
  postal_code: string
  city: string
  province: string
  country_code: string
  phone: string
}

export type ReviewedCheckout = {
  version: 1 | typeof CHECKOUT_REVIEW_VERSION
  requested_delivery_at?: string | null
  customer_id: string
  destination: ReviewedCheckoutAddress
  contact: {
    first_name: string
    last_name: string
    phone: string
    email: string
  }
  order_language: Locale
  reviewed_at: string
}

export type ReviewedCheckoutInput = Omit<
  ReviewedCheckout,
  "version" | "reviewed_at"
>

export type ReviewedCheckoutCartFacts = {
  customer_id: string | null
  email: string | null
  shipping_address: ReviewedCheckoutAddress | null
}

/** The immutable facts Feature #46 must copy when it places an Order. */
export const createReviewedCheckout = (
  input: ReviewedCheckoutInput,
  reviewedAt: string,
): ReviewedCheckout => ({
  ...input,
  version: CHECKOUT_REVIEW_VERSION,
  reviewed_at: reviewedAt,
  destination: { ...input.destination },
  contact: { ...input.contact },
})

export const reviewedCheckoutIsComplete = (review: ReviewedCheckout) =>
  Boolean(
    (review.version === 1 || review.version === CHECKOUT_REVIEW_VERSION) &&
    (review.version === 1 ||
      review.requested_delivery_at == null ||
      typeof review.requested_delivery_at === "string") &&
    review.customer_id &&
    review.destination.first_name &&
    review.destination.last_name &&
    review.destination.address_1 &&
    review.destination.postal_code &&
    review.destination.city &&
    review.destination.country_code &&
    review.destination.phone &&
    review.contact.first_name &&
    review.contact.last_name &&
    review.contact.phone &&
    review.contact.email &&
    review.order_language,
  )

export const isReviewedCheckout = (
  value: unknown,
): value is ReviewedCheckout => {
  if (!value || typeof value !== "object") return false

  const review = value as Partial<ReviewedCheckout>
  const destination = review.destination
  const contact = review.contact

  if (!destination || typeof destination !== "object") return false
  if (!contact || typeof contact !== "object") return false

  return (
    typeof review.version === "number" &&
    typeof review.customer_id === "string" &&
    typeof review.order_language === "string" &&
    typeof review.reviewed_at === "string" &&
    Object.values(destination).every((item) => typeof item === "string") &&
    Object.values(contact).every((item) => typeof item === "string") &&
    reviewedCheckoutIsComplete(review as ReviewedCheckout)
  )
}

export const reviewedCheckoutMatchesCart = (
  review: ReviewedCheckout,
  cart: ReviewedCheckoutCartFacts,
) =>
  reviewedCheckoutIsComplete(review) &&
  review.customer_id === cart.customer_id &&
  review.contact.email === cart.email &&
  !!cart.shipping_address &&
  (
    Object.keys(review.destination) as Array<keyof ReviewedCheckoutAddress>
  ).every(
    (key) =>
      normalizeAddressValue(review.destination[key]) ===
      normalizeAddressValue(cart.shipping_address?.[key]),
  )

const normalizeAddressValue = (value: unknown) =>
  value == null ? "" : String(value)

export const SCHEDULED_DELIVERY_TEXT = {
  da: {
    label: "Ønsket levering",
    asap: "Hurtigst muligt",
    later: "Senere i dag",
    asapHint: "Leveres, så snart maden er klar",
    laterHint: "Vælg et tidspunkt i dag",
    timeLabel: "Tidspunkt",
    today: "i dag kl.",
    notApplicable: "Ikke relevant (N/A)",
    staleTime: (time: string, canChooseAnother: boolean) =>
      `Det ønskede tidspunkt ${time} er ikke længere muligt. ${
        canChooseAnother
          ? "Vælg et nyt tidspunkt eller hurtigst muligt."
          : "Der er ingen andre tidspunkter i dag, så fortsæt med hurtigst muligt."
      }`,
  },
  en: {
    label: "Requested delivery",
    asap: "As soon as possible",
    later: "Later today",
    asapHint: "Delivered as soon as the food is ready",
    laterHint: "Choose a time today",
    timeLabel: "Time",
    today: "today",
    notApplicable: "Not applicable (N/A)",
    staleTime: (time: string, canChooseAnother: boolean) =>
      `Your requested time ${time} is no longer available. ${
        canChooseAnother
          ? "Choose a new time or as soon as possible."
          : "No other time is left today, so continue with as soon as possible."
      }`,
  },
} as const

/** A requested time on the Copenhagen calendar, relative to the viewer's current day. */
export function formatRequestedDelivery(
  instant: string,
  locale: Locale,
  now: Date = new Date(),
) {
  const date = new Date(instant)
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Copenhagen",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Copenhagen",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
  if (day.format(date) === day.format(now))
    return `${SCHEDULED_DELIVERY_TEXT[locale].today} ${time}`
  const formattedDate = new Intl.DateTimeFormat(
    locale === "da" ? "da-DK" : "en-GB",
    {
      timeZone: "Europe/Copenhagen",
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  ).format(date)
  return `${formattedDate} ${locale === "da" ? "kl." : "at"} ${time}`
}

/**
 * The line shown for a Scheduled Order, "Requested delivery: today 18:30":
 * what the Customer asked for, never an arrival or preparation time.
 */
export const formatRequestedDeliveryLine = (
  instant: string,
  locale: Locale,
  now: Date = new Date(),
) =>
  `${SCHEDULED_DELIVERY_TEXT[locale].label}: ${formatRequestedDelivery(instant, locale, now)}`
