import { describeOpenOrder, type OpenOrder } from "../open-orders"

const NOW = Date.parse("2026-12-04T12:00:00Z")

const order = (overrides: Partial<OpenOrder> = {}): OpenOrder => ({
  order_id: "order_01",
  order_reference: 1042,
  restaurant: { id: "rest_01", name: "Pizzeria Napoli" },
  stage: "accepted_or_preparing",
  accepted_at: "2026-12-04T11:48:00Z",
  preparation_started_at: "2026-12-04T11:50:00Z",
  total: { amount_including_vat: 249, currency_code: "dkk" },
  available_actions: ["cancel_with_partial_refund"],
  ...overrides,
})

describe("describeOpenOrder: the cells of one Open Orders table row (#313)", () => {
  it("names the reference, Restaurant, stage, total paid and time since acceptance", () => {
    expect(describeOpenOrder(order(), NOW)).toEqual({
      reference: "Order #1042",
      restaurant: "Pizzeria Napoli",
      stage: "Accepted or preparing",
      paid: "DKK\u00a0249.00", // en-GB puts a no-break space after the code
      age: "12 min ago",
    })
  })

  it.each([
    {
      accepted_at: "2026-12-04T12:00:00Z",
      age: "0 min ago",
      reason: "BVA: on 0, just accepted",
    },
    {
      accepted_at: "2026-12-04T12:01:00Z",
      age: "0 min ago",
      reason: "BVA: below 0, a clock ahead never shows a negative age",
    },
    {
      accepted_at: "2026-12-04T11:59:00Z",
      age: "1 min ago",
      reason: "BVA: above 0",
    },
    {
      accepted_at: "2026-12-04T11:01:00Z",
      age: "59 min ago",
      reason: "BVA: below 60, still minutes",
    },
    {
      accepted_at: "2026-12-04T11:00:00Z",
      age: "1 h 0 min ago",
      reason: "BVA: on 60, hours begin",
    },
    {
      accepted_at: "2026-12-04T10:59:00Z",
      age: "1 h 1 min ago",
      reason: "BVA: above 60",
    },
    {
      accepted_at: "2026-12-04T09:25:00Z",
      age: "2 h 35 min ago",
      reason: "EP: hours and minutes",
    },
  ])("shows $age ($reason)", ({ accepted_at, age }) => {
    expect(describeOpenOrder(order({ accepted_at }), NOW).age).toBe(age)
  })

  it.each([
    {
      overrides: { order_reference: null },
      cell: "reference",
      text: "Order #unknown",
      reason: "EP: no reference recorded",
    },
    {
      overrides: { restaurant: { id: "rest_01", name: null } },
      cell: "restaurant",
      text: "Unknown Restaurant",
      reason: "EP: Restaurant without a name",
    },
    {
      overrides: { total: null },
      cell: "paid",
      text: "Not recorded",
      reason: "EP: no total recorded",
    },
  ] as const)(
    "names a missing value as $text ($reason)",
    ({ overrides, cell, text }) => {
      expect(describeOpenOrder(order(overrides), NOW)[cell]).toBe(text)
    },
  )
})
