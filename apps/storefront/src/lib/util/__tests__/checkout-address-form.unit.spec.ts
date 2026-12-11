import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { reviewCheckoutForm } from "../checkout-address-form.ts"

const REVIEWED_AT = "2026-12-10T12:00:00.000Z"

const shipping = {
  "shipping_address.first_name": " Maja ",
  "shipping_address.last_name": "Jensen",
  "shipping_address.address_1": "Testvej 12A",
  "shipping_address.address_2": "1. tv",
  "shipping_address.company": "",
  "shipping_address.postal_code": "2100",
  "shipping_address.city": "København",
  "shipping_address.country_code": "dk",
  "shipping_address.province": "",
  "shipping_address.phone": "12 34 56 78",
}
const billing = {
  "billing_address.first_name": "Bo",
  "billing_address.last_name": "Holm",
  "billing_address.address_1": "Ny Vej 3",
  "billing_address.address_2": "ignored",
  "billing_address.company": "Holm ApS",
  "billing_address.postal_code": "8000",
  "billing_address.city": "Aarhus",
  "billing_address.country_code": "dk",
  "billing_address.province": "",
  "billing_address.phone": "87 65 43 21",
}
const valid = {
  ...shipping,
  email: "maja@example.test",
  order_language: "da",
  same_as_billing: "on",
}

const formOf = (entries: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(entries)) form.set(name, value)
  return form
}
const review = (
  entries: Record<string, string>,
  owners: { customerId?: string; cartCustomerId?: string | null } = {},
) =>
  reviewCheckoutForm({
    formData: formOf(entries),
    customerId: "cus_1",
    cartCustomerId: "cus_1",
    reviewedAt: REVIEWED_AT,
    ...owners,
  })

const storedShipping = {
  first_name: "Maja",
  last_name: "Jensen",
  address_1: "Testvej 12A",
  address_2: "1. tv",
  company: "",
  postal_code: "2100",
  city: "København",
  country_code: "dk",
  province: "",
  phone: "+4512345678",
}

describe("the address step's form as the cart stores it", () => {
  it("EP: trims the fields, stores the phone in full and bills the same address", () =>
    assert.deepEqual(review(valid), {
      orderLanguage: "da",
      addresses: {
        shipping_address: storedShipping,
        email: "maja@example.test",
        billing_address: storedShipping,
      },
      review: {
        version: 2,
        reviewed_at: REVIEWED_AT,
        customer_id: "cus_1",
        destination: storedShipping,
        contact: {
          first_name: "Maja",
          last_name: "Jensen",
          phone: "+4512345678",
          email: "maja@example.test",
        },
        order_language: "da",
        requested_delivery_at: null,
      },
    }))

  it("EP: another billing address is read from its own fields", () => {
    const result = review({ ...valid, ...billing, same_as_billing: "" })
    assert.ok(!("error" in result))
    assert.deepEqual(result.addresses.billing_address, {
      first_name: "Bo",
      last_name: "Holm",
      address_1: "Ny Vej 3",
      address_2: "",
      company: "Holm ApS",
      postal_code: "8000",
      city: "Aarhus",
      country_code: "dk",
      province: "",
      phone: "+4587654321",
    })
  })

  it("EP: a requested delivery time is kept for the review", () => {
    const at = "2026-12-10T18:00:00.000Z"
    const result = review({ ...valid, requested_delivery_at: at })
    assert.ok(!("error" in result))
    assert.equal(result.review.requested_delivery_at, at)
  })
})

describe("the first reason the address step refuses its form", () => {
  const cases: {
    reason: string
    entries: Record<string, string>
    owners?: { customerId?: string; cartCustomerId?: string | null }
    error: string
  }[] = [
    {
      reason: "EP: an unknown Order language",
      entries: { ...valid, order_language: "sv" },
      error: "customer_language_invalid",
    },
    {
      reason: "EP: an invalid delivery address",
      entries: { ...valid, "shipping_address.postal_code": "999" },
      error: "customer_address_postal_code_invalid",
    },
    {
      reason: "EP: a basket of another Customer",
      entries: valid,
      owners: { cartCustomerId: "cus_2" },
      error: "checkout_cart_not_owned",
    },
    {
      reason: "EP: a basket that could not be read",
      entries: valid,
      owners: { cartCustomerId: undefined },
      error: "checkout_cart_not_owned",
    },
    {
      reason: "EP: no email for the review",
      entries: { ...valid, email: " " },
      error: "checkout_review_incomplete",
    },
    {
      reason: "EP: an invalid billing address",
      entries: {
        ...valid,
        ...billing,
        same_as_billing: "",
        "billing_address.city": "",
      },
      error: "customer_address_city_required",
    },
    {
      reason: "DT: the language is checked before the address",
      entries: {
        ...valid,
        order_language: "",
        "shipping_address.postal_code": "",
      },
      error: "customer_language_invalid",
    },
    {
      reason: "DT: the address is checked before the basket's owner",
      entries: { ...valid, "shipping_address.city": "" },
      owners: { cartCustomerId: null },
      error: "customer_address_city_required",
    },
    {
      reason: "DT: the basket's owner is checked before the billing address",
      entries: { ...valid, same_as_billing: "" },
      owners: { cartCustomerId: null },
      error: "checkout_cart_not_owned",
    },
  ]
  for (const { reason, entries, owners, error } of cases)
    it(reason, () => assert.deepEqual(review(entries, owners), { error }))
})
