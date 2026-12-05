import { requestedDeliveryText } from "../requested-delivery"

describe("Requested delivery time on the Admin Order page (#304)", () => {
  it.each([
    {
      value: "2026-12-03T17:30:00.000Z",
      expected: "3 Dec 2026, 18:30 (Copenhagen)",
      reason: "EP: a winter time reads one hour ahead of UTC",
    },
    {
      value: "2026-07-01T16:00:00.000Z",
      expected: "1 Jul 2026, 18:00 (Copenhagen)",
      reason: "EP: a summer time reads two hours ahead of UTC",
    },
    {
      value: "2026-12-31T23:15:00.000Z",
      expected: "1 Jan 2027, 00:15 (Copenhagen)",
      reason: "BVA: a time past midnight Copenhagen reads on the next day",
    },
    {
      value: null,
      expected: null,
      reason: "EP: an as soon as possible Order (null) has no requested time",
    },
    {
      value: undefined,
      expected: null,
      reason:
        "EP: an Order read without its operation record (undefined) has no requested time",
    },
  ])("$reason", ({ value, expected }) => {
    expect(requestedDeliveryText(value)).toBe(expected)
  })
})
