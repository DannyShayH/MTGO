import assert from "node:assert/strict"
import test from "node:test"
import {
  createReviewedCheckout,
  SCHEDULED_DELIVERY_TEXT,
  formatRequestedDelivery,
  formatRequestedDeliveryLine,
  isReviewedCheckout,
  reviewedCheckoutIsComplete,
  reviewedCheckoutMatchesCart,
} from "../checkout.ts"

const address = {
  first_name: "Ada",
  last_name: "Lovelace",
  company: "",
  address_1: "Testvej 12",
  address_2: "",
  postal_code: "2200",
  city: "København N",
  province: "",
  country_code: "dk",
  phone: "+45 12 34 56 78",
}

test("creates a complete reviewed checkout copy", () => {
  const review = createReviewedCheckout(
    {
      customer_id: "cus_123",
      destination: address,
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "+45 12 34 56 78",
        email: "ada@example.com",
      },
      order_language: "da",
    },
    "2026-11-15T12:00:00.000Z",
  )

  assert.equal(review.version, 2)
  assert.equal(review.destination.address_1, "Testvej 12")
  assert.equal(review.order_language, "da")
  assert.equal(reviewedCheckoutIsComplete(review), true)

  address.address_1 = "Changedvej 99"
  assert.equal(review.destination.address_1, "Testvej 12")
  assert.equal(isReviewedCheckout(review), true)
  assert.equal(
    reviewedCheckoutMatchesCart(review, {
      customer_id: "cus_123",
      email: "ada@example.com",
      shipping_address: review.destination,
    }),
    true,
  )
})

const incompleteReviewCases = [
  {
    name: "missing destination phone",
    input: { destination: { ...address, phone: "" } },
    reason: "EP invalid required string",
  },
  {
    name: "missing contact phone",
    input: {
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "",
        email: "ada@example.com",
      },
    },
    reason: "EP invalid required string",
  },
  {
    name: "missing contact email",
    input: {
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "+45 12 34 56 78",
        email: "",
      },
    },
    reason: "EP invalid required string",
  },
  {
    name: "missing customer ownership",
    input: { customer_id: "" },
    reason: "EP invalid ownership identifier",
  },
] as const

for (const { name, input, reason } of incompleteReviewCases) {
  test(`rejects ${name} (${reason})`, () => {
    const review = createReviewedCheckout(
      {
        customer_id: input.customer_id ?? "cus_123",
        destination: input.destination ?? address,
        contact: input.contact ?? {
          first_name: "Ada",
          last_name: "Lovelace",
          phone: "+45 12 34 56 78",
          email: "ada@example.com",
        },
        order_language: "en",
      },
      "2026-11-15T12:00:00.000Z",
    )

    assert.equal(reviewedCheckoutIsComplete(review), false)
  })
}

test("rejects a review whose facts no longer match the cart", () => {
  const review = createReviewedCheckout(
    {
      customer_id: "cus_123",
      destination: address,
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "+45 12 34 56 78",
        email: "ada@example.com",
      },
      order_language: "en",
    },
    "2026-11-15T12:00:00.000Z",
  )

  assert.equal(
    reviewedCheckoutMatchesCart(review, {
      customer_id: "cus_123",
      email: "ada@example.com",
      shipping_address: { ...address, city: "Aarhus" },
    }),
    false,
  )
})

test("matches a cart that omits empty optional address fields", () => {
  const review = createReviewedCheckout(
    {
      customer_id: "cus_123",
      destination: address,
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "+45 12 34 56 78",
        email: "ada@example.com",
      },
      order_language: "en",
    },
    "2026-11-15T12:00:00.000Z",
  )
  const cartAddress = {
    ...address,
    address_2: undefined,
    company: undefined,
    province: undefined,
  } as unknown as typeof address

  assert.equal(
    reviewedCheckoutMatchesCart(review, {
      customer_id: "cus_123",
      email: "ada@example.com",
      shipping_address: cartAddress,
    }),
    true,
  )
})

test("accepts legacy as-soon-as-possible and scheduled reviews", () => {
  const review = createReviewedCheckout(
    {
      customer_id: "cus_123",
      destination: address,
      contact: {
        first_name: "Ada",
        last_name: "Lovelace",
        phone: "+45 12 34 56 78",
        email: "ada@example.com",
      },
      order_language: "en",
      requested_delivery_at: "2026-12-01T17:30:00.000Z",
    },
    "2026-12-01T15:00:00.000Z",
  )
  assert.equal(isReviewedCheckout(review), true)
  assert.equal(
    isReviewedCheckout({
      ...review,
      version: 1,
      requested_delivery_at: undefined,
    }),
    true,
  )
  assert.equal(
    isReviewedCheckout({ ...review, requested_delivery_at: 123 }),
    false,
  )
})

test("formats requested delivery on the Copenhagen date", () => {
  const instant = "2026-12-01T17:30:00Z"
  assert.equal(
    formatRequestedDelivery(instant, "da", new Date("2026-12-01T22:30:00Z")),
    "i dag kl. 18:30",
  )
  assert.equal(
    formatRequestedDelivery(instant, "en", new Date("2026-12-01T22:30:00Z")),
    "today 18:30",
  )
  assert.equal(
    formatRequestedDelivery(instant, "da", new Date("2026-12-01T23:30:00Z")),
    "1. dec. 2026 kl. 18:30",
  )
  assert.equal(
    formatRequestedDelivery(instant, "en", new Date("2026-12-01T23:30:00Z")),
    "1 Dec 2026 at 18:30",
  )
})

test("words a Scheduled Order's line as the requested delivery, never an arrival or preparation time (#302)", () => {
  const instant = "2026-12-01T17:30:00Z"
  const now = new Date("2026-12-01T12:00:00Z")
  assert.equal(
    formatRequestedDeliveryLine(instant, "da", now),
    "Ønsket levering: i dag kl. 18:30",
  )
  assert.equal(
    formatRequestedDeliveryLine(instant, "en", now),
    "Requested delivery: today 18:30",
  )
})

test("names a stale requested time and what to do instead, in both languages", () => {
  assert.equal(
    SCHEDULED_DELIVERY_TEXT.da.staleTime("i dag kl. 18:30", true),
    "Det ønskede tidspunkt i dag kl. 18:30 er ikke længere muligt. Vælg et nyt tidspunkt eller hurtigst muligt.",
  )
  assert.equal(
    SCHEDULED_DELIVERY_TEXT.en.staleTime("today 18:30", true),
    "Your requested time today 18:30 is no longer available. Choose a new time or as soon as possible.",
  )
  assert.equal(
    SCHEDULED_DELIVERY_TEXT.da.staleTime("i dag kl. 18:30", false),
    "Det ønskede tidspunkt i dag kl. 18:30 er ikke længere muligt. Der er ingen andre tidspunkter i dag, så fortsæt med hurtigst muligt.",
  )
  assert.equal(
    SCHEDULED_DELIVERY_TEXT.en.staleTime("today 18:30", false),
    "Your requested time today 18:30 is no longer available. No other time is left today, so continue with as soon as possible.",
  )
})
