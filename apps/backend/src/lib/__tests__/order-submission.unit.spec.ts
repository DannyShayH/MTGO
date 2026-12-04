import { judgeSubmissions, type Submission } from "../order-submission"

/** One answered submission: 200, its own Order, one payment. */
const submission = (index: number, ms: number): Submission => ({
  status: 200,
  ms,
  order_id: `order_${index}`,
  payments: 1,
})

/** Twenty clean submissions of 100, 200, ... 2000 ms. */
const twenty = () =>
  Array.from({ length: 20 }, (_, index) => submission(index, (index + 1) * 100))

describe("judgeSubmissions", () => {
  it("meets the target when every submission placed its own paid Order within five seconds", () => {
    expect(judgeSubmissions(twenty(), { ordersPlaced: 20 })).toEqual({
      submissions: 20,
      failed: 0,
      within_target: "100.0%",
      p50_ms: 1000,
      p95_ms: 1900,
      max_ms: 2000,
      distinct_orders: 20,
      orders_placed: 20,
      one_payment_each: true,
      met: true,
    })
  })

  /** The twenty clean submissions with submission 7 replaced. */
  const withSeventh = (changed: Partial<Submission>) =>
    twenty().map((entry, index) =>
      index === 7 ? { ...entry, ...changed } : entry,
    )

  it.each([
    {
      submissions: withSeventh({ ms: 5000 }),
      orders_placed: 20,
      met: true,
      reason: "BVA: exactly five seconds is within the target",
    },
    {
      submissions: withSeventh({ ms: 5001 }),
      orders_placed: 20,
      met: false,
      reason: "BVA: one submission over five seconds, though 95% are within",
    },
    {
      submissions: withSeventh({ status: 500, order_id: null, payments: 0 }),
      orders_placed: 19,
      met: false,
      reason: "DT: one submission refused, all others clean",
    },
    {
      submissions: withSeventh({ order_id: "order_0" }),
      orders_placed: 20,
      met: false,
      reason:
        "DT: two submissions returned the same Order (duplicate placement)",
    },
    {
      submissions: withSeventh({ payments: 2 }),
      orders_placed: 20,
      met: false,
      reason: "DT: one Order holds two payments (duplicate payment)",
    },
    {
      submissions: twenty(),
      orders_placed: 21,
      met: false,
      reason:
        "DT: the store holds one Order more than the submissions returned",
    },
    {
      submissions: [],
      orders_placed: 0,
      met: false,
      reason: "BVA: no submissions at all",
    },
  ])("met is $met when $reason", ({ submissions, orders_placed, met }) => {
    expect(
      judgeSubmissions(submissions, { ordersPlaced: orders_placed }).met,
    ).toBe(met)
  })
})
