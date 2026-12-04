import { offeredDeliveryTimes, releaseTime } from "../scheduled-delivery"

describe("offered delivery times", () => {
  it("includes closing and excludes opening, with an hour of lead time", () => {
    const times = offeredDeliveryTimes(
      [{ weekday: 2, opens_at: 600, closes_at: 720 }],
      new Date("2026-12-01T08:00:00Z"),
    )
    expect(times.map((time) => time.toISOString())).toEqual([
      "2026-12-01T09:15:00.000Z",
      "2026-12-01T09:30:00.000Z",
      "2026-12-01T09:45:00.000Z",
      "2026-12-01T10:00:00.000Z",
      "2026-12-01T10:15:00.000Z",
      "2026-12-01T10:30:00.000Z",
      "2026-12-01T10:45:00.000Z",
      "2026-12-01T11:00:00.000Z",
    ])
  })

  it.each([
    ["2027-03-28T00:00:00Z", "2027-03-28T01:00:00.000Z"],
    ["2026-10-24T23:00:00Z", "2026-10-25T02:00:00.000Z"],
  ])("skips missing or repeated local times on %s", (now, expected) => {
    const times = offeredDeliveryTimes(
      [{ weekday: 7, opens_at: 60, closes_at: 180 }],
      new Date(now),
    )
    expect(times.map((time) => time.toISOString())).toEqual([expected])
  })

  it("offers no times without opening hours", () => {
    expect(offeredDeliveryTimes([], new Date("2026-12-01T08:00:00Z"))).toEqual(
      [],
    )
  })

  it("respects a break and rounds up after the lead time", () => {
    const times = offeredDeliveryTimes(
      [
        { weekday: 2, opens_at: 600, closes_at: 615 },
        { weekday: 2, opens_at: 660, closes_at: 690 },
      ],
      new Date("2026-12-01T08:15:01Z"),
    )
    expect(times.map((time) => time.toISOString())).toEqual([
      "2026-12-01T10:15:00.000Z",
      "2026-12-01T10:30:00.000Z",
    ])
  })

  it("never offers times on the next day for an overnight period", () => {
    const times = offeredDeliveryTimes(
      [{ weekday: 2, opens_at: 1320, closes_at: 60 }],
      new Date("2026-12-01T21:30:00Z"),
    )
    expect(times.map((time) => time.toISOString())).toEqual([
      "2026-12-01T22:30:00.000Z",
      "2026-12-01T22:45:00.000Z",
    ])
  })

  // At 09:00 Copenhagen time a Customer chose 10:15 (09:15Z), which was
  // offered then; placement asks the rule again at its own `now` (#301).
  const requested = "2026-12-01T09:15:00.000Z"
  it.each([
    {
      placedAt: "2026-12-01T08:00:00Z",
      offered: true,
      reason: "EP: placed right after choosing, the time still qualifies",
    },
    {
      placedAt: "2026-12-01T08:15:00Z",
      offered: true,
      reason: "BVA: placed exactly an hour before, the lead is still met",
    },
    {
      placedAt: "2026-12-01T08:15:01Z",
      offered: false,
      reason: "BVA: placed a second later, the time has gone stale",
    },
    {
      placedAt: "2026-12-01T09:00:00Z",
      offered: false,
      reason: "EP: placed well after choosing, the time has gone stale",
    },
  ])("$reason", ({ placedAt, offered }) => {
    const times = offeredDeliveryTimes(
      [{ weekday: 2, opens_at: 600, closes_at: 720 }],
      new Date(placedAt),
    )
    expect(times.map((time) => time.toISOString()).includes(requested)).toBe(
      offered,
    )
  })
})

describe("Delivery release time", () => {
  it.each([
    {
      reason: "EP: as soon as possible",
      accepted: "2026-12-01T14:00:00Z",
      requested: null,
      expected: "2026-12-01T14:00:00.000Z",
    },
    {
      reason: "EP: scheduled with time to spare",
      accepted: "2026-12-01T14:00:00Z",
      requested: "2026-12-01T17:30:00Z",
      expected: "2026-12-01T16:45:00.000Z",
    },
    {
      reason: "EP: accepted after the release time",
      accepted: "2026-12-01T16:55:00Z",
      requested: "2026-12-01T17:30:00Z",
      expected: "2026-12-01T16:55:00.000Z",
    },
    {
      reason: "one minute before release",
      accepted: "2026-12-01T16:44:00Z",
      requested: "2026-12-01T17:30:00Z",
      expected: "2026-12-01T16:45:00.000Z",
    },
    {
      reason: "exactly at release",
      accepted: "2026-12-01T16:45:00Z",
      requested: "2026-12-01T17:30:00Z",
      expected: "2026-12-01T16:45:00.000Z",
    },
    {
      reason: "one minute after release",
      accepted: "2026-12-01T16:46:00Z",
      requested: "2026-12-01T17:30:00Z",
      expected: "2026-12-01T16:46:00.000Z",
    },
    {
      reason: "spring clock change",
      accepted: "2027-03-27T23:00:00Z",
      requested: "2027-03-28T01:15:00Z",
      expected: "2027-03-28T00:30:00.000Z",
    },
    {
      reason: "autumn clock change",
      accepted: "2026-10-24T23:00:00Z",
      requested: "2026-10-25T01:15:00Z",
      expected: "2026-10-25T00:30:00.000Z",
    },
  ])("$reason", ({ accepted, requested, expected }) => {
    expect(
      releaseTime(
        new Date(accepted),
        requested ? new Date(requested) : null,
      ).toISOString(),
    ).toBe(expected)
  })
})
