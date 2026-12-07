import type { RestaurantPhaseStatistics } from "../../../modules/order-operation/service"
import {
  arrivalEstimate,
  estimateBasisOf,
  PLATFORM_DEFAULTS,
  type ArrivalEstimateFacts,
  type EstimateBasis,
} from "../arrival-estimate"

const at = (time: string) => `2026-12-05T${time}.000Z`
const now = new Date(at("17:01:00"))

/** An accepted as soon as possible Order with a measured 10-minute trip. */
const accepted: ArrivalEstimateFacts = {
  state: "accepted",
  requested_delivery_at: null,
  accepted_at: at("17:00:00"),
  preparation_started_at: null,
  ready_at: null,
  picked_up_at: null,
  arrived_at: null,
  delivery_outcome: null,
  trip_duration_s: 600,
}

/** Different phase times per bound, as a Restaurant-history basis (#308) has. */
const wider: EstimateBasis = {
  ...PLATFORM_DEFAULTS,
  latest: { to_preparation: 5, preparation: 20, to_pickup: 12 },
}

describe("The Arrival estimate", () => {
  it.each<{
    facts: Partial<ArrivalEstimateFacts>
    basis?: EstimateBasis
    earliest: string
    latest: string
    reason: string
  }>([
    {
      facts: {},
      earliest: at("17:35:00"),
      latest: at("17:45:00"),
      reason:
        "EP anchor at acceptance: 17:00 + 3 + 12 + 10 min + 10 min trip = 17:35, widened to ten minutes",
    },
    {
      facts: { state: "preparing", preparation_started_at: at("17:04:00") },
      earliest: at("17:35:00"),
      latest: at("17:45:00"),
      reason:
        "EP anchor at preparation started: 17:04 + 12 + 10 min + trip = 17:36, rounded to 17:35-17:45",
    },
    {
      facts: {
        state: "ready",
        preparation_started_at: at("17:04:00"),
        ready_at: at("17:16:30"),
      },
      earliest: at("17:35:00"),
      latest: at("17:45:00"),
      reason:
        "EP anchor at ready: 17:16:30 + 10 min + trip = 17:36:30, rounded to 17:35-17:45",
    },
    {
      facts: {
        state: "ready",
        preparation_started_at: at("17:04:00"),
        ready_at: at("17:16:30"),
        picked_up_at: at("18:24:00"),
      },
      earliest: at("18:30:00"),
      latest: at("18:40:00"),
      reason:
        "EP anchor at pickup: 18:24 + trip = 18:34, 18:30-18:35 widened to ten minutes even after pickup",
    },
    {
      facts: { picked_up_at: at("17:20:00") },
      earliest: at("17:30:00"),
      latest: at("17:40:00"),
      reason:
        "DT pickup recorded without readiness or preparation start: pickup is still the anchor",
    },
    {
      facts: { trip_duration_s: 421 },
      basis: wider,
      earliest: at("17:30:00"),
      latest: at("17:45:00"),
      reason:
        "BVA rounding: 17:32:01 rounds down to 17:30 and 17:44:01 up to 17:45, already ten minutes wide",
    },
    {
      facts: { trip_duration_s: 300 },
      earliest: at("17:30:00"),
      latest: at("17:40:00"),
      reason:
        "BVA bounds exactly on five minutes stay put, and the empty window is widened by its upper bound",
    },
    {
      facts: { accepted_at: "2026-10-25T00:40:00.000Z" },
      earliest: "2026-10-25T01:15:00.000Z",
      latest: "2026-10-25T01:25:00.000Z",
      reason:
        "BVA 25 October 2026: accepted 02:40 CEST, window 02:15-02:25 CET after clocks go back",
    },
    {
      facts: { accepted_at: "2026-10-25T00:20:00.000Z" },
      earliest: "2026-10-25T00:55:00.000Z",
      latest: "2026-10-25T02:05:00.000Z",
      reason:
        "BVA 25 October 2026: 02:55 CEST to 02:05 CET would read backwards, so the upper bound moves to 03:05 CET, ten minutes on the Copenhagen clock",
    },
    {
      facts: { accepted_at: "2027-03-28T00:33:00.000Z", trip_duration_s: 630 },
      earliest: "2027-03-28T01:05:00.000Z",
      latest: "2027-03-28T01:15:00.000Z",
      reason:
        "BVA 28 March 2027: accepted 01:33 CET, 03:08:30 CEST rounds to 03:05-03:15 CEST after clocks go forward",
    },
  ])("$reason", ({ facts, basis = PLATFORM_DEFAULTS, earliest, latest }) => {
    expect(
      arrivalEstimate({ ...accepted, ...facts }, new Date(earliest), basis),
    ).toEqual({
      status: "estimated",
      earliest,
      latest,
      basis: "platform_defaults",
    })
  })

  it.each([
    {
      facts: {},
      time: "2026-12-05T17:44:59.999Z",
      status: "estimated",
      reason: "BVA one millisecond before latest is estimated",
    },
    {
      facts: {},
      time: "2026-12-05T17:45:00.000Z",
      status: "estimated",
      reason: "BVA exactly latest is still estimated",
    },
    {
      facts: {},
      time: "2026-12-05T17:45:00.001Z",
      status: "late",
      reason: "BVA one millisecond after latest is late",
    },
    {
      facts: { picked_up_at: at("17:46:00") },
      time: at("17:46:00"),
      status: "estimated",
      reason: "EP pickup moves the window after it goes late",
    },
    {
      facts: { arrived_at: at("17:46:00") },
      time: at("17:46:00"),
      status: null,
      reason: "EP recorded arrival removes a late estimate",
    },
  ])("$reason", ({ facts, time, status }) => {
    const result = arrivalEstimate(
      { ...accepted, ...facts },
      new Date(time),
      PLATFORM_DEFAULTS,
    )
    expect(result?.status ?? null).toBe(status)
    if (status === "late")
      expect(result).toEqual({
        status: "late",
        earliest: at("17:35:00"),
        latest: at("17:45:00"),
        basis: "platform_defaults",
      })
  })

  it("EP: the window depends only on recorded milestones, never on the time of the read", () => {
    expect(
      arrivalEstimate(accepted, new Date(at("17:44:00")), PLATFORM_DEFAULTS),
    ).toEqual(arrivalEstimate(accepted, now, PLATFORM_DEFAULTS))
  })

  it.each<{
    facts: Partial<ArrivalEstimateFacts>
    expected: ReturnType<typeof arrivalEstimate>
    reason: string
  }>([
    {
      facts: { trip_duration_s: null },
      expected: {
        status: "unavailable",
        earliest: null,
        latest: null,
        basis: "platform_defaults",
      },
      reason: "DT R1: no route duration is unavailable, without times",
    },
    {
      facts: { state: "awaiting_acceptance", accepted_at: null },
      expected: null,
      reason: "DT R2: not shown before acceptance",
    },
    {
      facts: { requested_delivery_at: at("19:00:00") },
      expected: null,
      reason: "DT R3: not shown for a Scheduled Order",
    },
    {
      facts: { picked_up_at: at("17:30:00"), arrived_at: at("17:39:00") },
      expected: null,
      reason: "DT R4: not shown after the agent records arrival",
    },
    {
      facts: { state: "cancelled" },
      expected: null,
      reason: "DT R5: not shown after cancellation",
    },
    {
      facts: { delivery_outcome: "failed", picked_up_at: at("17:30:00") },
      expected: null,
      reason: "DT R6: not shown after a failed Delivery",
    },
    {
      facts: { delivery_outcome: "delivered" },
      expected: null,
      reason: "DT R7: not shown after handover",
    },
    {
      facts: { state: "cancelled", trip_duration_s: null },
      expected: null,
      reason:
        "DT R5 with R1: not shown, rather than unavailable, when both apply",
    },
  ])("$reason", ({ facts, expected }) => {
    expect(
      arrivalEstimate({ ...accepted, ...facts }, now, PLATFORM_DEFAULTS),
    ).toEqual(expected)
  })
})

/** Five qualifying Orders: medians 2, 8 and 5 minutes, 80th percentiles 4, 15 and 11. */
const history: RestaurantPhaseStatistics = {
  qualifying_orders: 5,
  to_preparation: { samples: 5, median_seconds: 120, p80_seconds: 240 },
  preparation: { samples: 5, median_seconds: 480, p80_seconds: 900 },
  to_pickup: { samples: 5, median_seconds: 300, p80_seconds: 660 },
}
const noSamples = { samples: 0, median_seconds: null, p80_seconds: null }

describe("The Arrival estimate's basis (#308)", () => {
  const defaultWindow = {
    status: "estimated",
    earliest: at("17:35:00"),
    latest: at("17:45:00"),
    basis: "platform_defaults",
  }

  it.each<{
    statistics: RestaurantPhaseStatistics
    expected: object
    reason: string
  }>([
    {
      statistics: { ...history, qualifying_orders: 4 },
      expected: defaultWindow,
      reason: "BVA four qualifying Orders: platform defaults",
    },
    {
      statistics: history,
      expected: {
        status: "estimated",
        earliest: at("17:25:00"),
        latest: at("17:40:00"),
        basis: "restaurant_history",
      },
      reason:
        "BVA five qualifying Orders: 17:00 + medians 15 min + 10 min trip = 17:25, and + 80th percentiles 30 min + trip = 17:40",
    },
    {
      statistics: {
        ...history,
        preparation: { samples: 4, median_seconds: 60, p80_seconds: 60 },
      },
      expected: {
        status: "estimated",
        earliest: at("17:25:00"),
        latest: at("17:40:00"),
        basis: "restaurant_history",
      },
      reason:
        "BVA a phase with four samples uses its default: 2 + 12 + 5 + 10 = 17:29 and 4 + 12 + 11 + 10 = 17:37",
    },
    {
      statistics: {
        ...history,
        to_preparation: noSamples,
        preparation: noSamples,
      },
      expected: {
        status: "estimated",
        earliest: at("17:30:00"),
        latest: at("17:40:00"),
        basis: "restaurant_history",
      },
      reason:
        "EP preparation start never recorded: both its phases use their defaults, 3 + 12 + 5 + 10 = 17:30 and 3 + 12 + 11 + 10 = 17:36",
    },
    {
      statistics: {
        qualifying_orders: 0,
        to_preparation: noSamples,
        preparation: noSamples,
        to_pickup: noSamples,
      },
      expected: defaultWindow,
      reason: "EP no qualifying Orders: platform defaults",
    },
  ])("$reason", ({ statistics, expected }) => {
    expect(arrivalEstimate(accepted, now, estimateBasisOf(statistics))).toEqual(
      expected,
    )
  })
})
