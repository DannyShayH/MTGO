import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  claimNotice,
  measuredOrderIds,
  pageNumber,
  showsDistances,
} from "../workspace.ts"

describe("the page of available deliveries in the address", () => {
  for (const { reason, value, expected } of [
    { reason: "EP: no page opens the first", value: undefined, expected: 1 },
    { reason: "BVA: the first page", value: "1", expected: 1 },
    { reason: "EP: a later page", value: "3", expected: 3 },
    { reason: "BVA: page 0 does not exist", value: "0", expected: 1 },
    { reason: "EP: a negative page", value: "-2", expected: 1 },
    { reason: "EP: a fraction", value: "1.5", expected: 1 },
    { reason: "EP: not a number", value: "next", expected: 1 },
    { reason: "EP: an empty value", value: "", expected: 1 },
    {
      reason: "BVA: beyond the exact whole numbers",
      value: "9007199254740992",
      expected: 1,
    },
  ])
    it(reason, () => assert.equal(pageNumber(value), expected))
})

const listed = [
  { order_id: "order_1", trip_distance_km: null },
  { order_id: "order_2", trip_distance_km: null },
]
const toCollect = {
  order_id: "order_9",
  picked_up_at: null,
  trip_distance_km: null,
}
const collected = { ...toCollect, picked_up_at: "2026-12-11T12:00:00.000Z" }

describe("the pickups the agent may measure their distance to (#191)", () => {
  for (const { reason, current, available, expected } of [
    {
      reason: "DT: the delivery to collect comes before the listed work",
      current: toCollect,
      available: listed,
      expected: ["order_9", "order_1", "order_2"],
    },
    {
      reason: "DT: a collected delivery has no pickup left",
      current: collected,
      available: listed,
      expected: ["order_1", "order_2"],
    },
    {
      reason: "EP: no current delivery",
      current: null,
      available: listed,
      expected: ["order_1", "order_2"],
    },
    {
      reason: "EP: both reads failed",
      current: undefined,
      available: undefined,
      expected: [],
    },
  ])
    it(reason, () =>
      assert.deepEqual(measuredOrderIds(current, available), expected),
    )
})

describe("whether the distance provider is credited", () => {
  for (const { reason, current, available, expected } of [
    {
      reason: "DT: a pickup can be measured",
      current: toCollect,
      available: [],
      expected: true,
    },
    {
      reason: "DT: listed work can be measured",
      current: null,
      available: listed,
      expected: true,
    },
    {
      reason: "BVA: a collected delivery shows a trip of 0 km",
      current: { ...collected, trip_distance_km: 0 },
      available: [],
      expected: true,
    },
    {
      reason: "DT: a collected delivery without a trip distance",
      current: collected,
      available: [],
      expected: false,
    },
    {
      reason: "EP: nothing to show",
      current: null,
      available: undefined,
      expected: false,
    },
  ])
    it(reason, () => assert.equal(showsDistances(current, available), expected))
})

describe("what the workspace says about claiming", () => {
  for (const { reason, current, count, expected } of [
    {
      reason: "DT: a free agent with work to claim is told how",
      current: null,
      count: 1,
      expected: "hint",
    },
    {
      reason: "DT: an agent with a delivery is told to finish it first",
      current: toCollect,
      count: 1,
      expected: "busy",
    },
    {
      reason: "DT: an unknown current delivery is not guessed at",
      current: undefined,
      count: 1,
      expected: null,
    },
    {
      reason: "BVA: no work, nothing to say to a free agent",
      current: null,
      count: 0,
      expected: null,
    },
    {
      reason: "BVA: no work, nothing to say to a busy agent",
      current: toCollect,
      count: 0,
      expected: null,
    },
  ])
    it(reason, () => assert.equal(claimNotice(current, count), expected))
})
