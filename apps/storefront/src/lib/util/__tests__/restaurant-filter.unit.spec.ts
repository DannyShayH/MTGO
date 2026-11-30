import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { CuisineCode } from "@dtc/i18n"
import {
  filterRestaurants,
  listCuisineChips,
  readCuisine,
} from "../restaurant-filter.ts"

const listing = [
  { id: "bella", orderable: true, cuisines: ["pizza", "italian"] },
  { id: "latiner", orderable: false, cuisines: ["pizza"] },
  { id: "baan", orderable: true, cuisines: ["asian", "thai"] },
  { id: "khachapuri", orderable: true, cuisines: [] },
]
const ids = (items: { id: string }[]) => items.map(({ id }) => id)

describe("filterRestaurants", () => {
  // Decision table: cuisine chosen or not × Open now on or off.
  const cases: {
    reason: string
    cuisine?: CuisineCode
    openOnly: boolean
    expected: string[]
  }[] = [
    {
      reason:
        "DT: nothing chosen lists every Restaurant, also one without a cuisine",
      openOnly: false,
      expected: ["bella", "latiner", "baan", "khachapuri"],
    },
    {
      reason: "DT: a cuisine alone keeps the Restaurants that have it",
      cuisine: "pizza",
      openOnly: false,
      expected: ["bella", "latiner"],
    },
    {
      reason: "DT: Open now alone keeps the orderable Restaurants",
      openOnly: true,
      expected: ["bella", "baan", "khachapuri"],
    },
    {
      reason: "DT: a cuisine and Open now together narrow to both",
      cuisine: "pizza",
      openOnly: true,
      expected: ["bella"],
    },
    {
      reason: "EP: a cuisine no listed Restaurant has leaves none",
      cuisine: "sushi",
      openOnly: false,
      expected: [],
    },
  ]
  for (const { reason, cuisine, openOnly, expected } of cases)
    it(reason, () => {
      assert.deepEqual(
        ids(filterRestaurants(listing, { cuisine, openOnly })),
        expected,
      )
    })
})

describe("listCuisineChips", () => {
  const cases: {
    reason: string
    items: typeof listing
    chosen?: CuisineCode
    expected: CuisineCode[]
  }[] = [
    {
      reason: "EP: the listed Restaurants' cuisines, in the fixed list's order",
      items: listing,
      expected: ["pizza", "asian", "thai", "italian"],
    },
    {
      reason:
        "EP: a chosen cuisine the listing lacks stays first, so it can be cleared",
      items: listing.slice(2),
      chosen: "sushi",
      expected: ["sushi", "asian", "thai"],
    },
    {
      reason: "BVA: no Restaurant with a cuisine offers no chips",
      items: [listing[3]],
      expected: [],
    },
  ]
  for (const { reason, items, chosen, expected } of cases)
    it(reason, () => {
      assert.deepEqual(listCuisineChips(items, chosen), expected)
    })
})

describe("readCuisine", () => {
  const cases: {
    reason: string
    params: Record<string, string | string[] | undefined>
    expected: CuisineCode | undefined
  }[] = [
    {
      reason: "EP: a listed code",
      params: { cuisine: "pizza" },
      expected: "pizza",
    },
    {
      reason: "EP: a repeated parameter reads the first",
      params: { cuisine: ["thai", "pizza"] },
      expected: "thai",
    },
    {
      reason: "EP: free text is not a cuisine",
      params: { cuisine: "Fusion" },
      expected: undefined,
    },
    {
      reason: "EP: a code in the wrong case is not a cuisine",
      params: { cuisine: "Pizza" },
      expected: undefined,
    },
    { reason: "BVA: no parameter", params: {}, expected: undefined },
  ]
  for (const { reason, params, expected } of cases)
    it(reason, () => {
      assert.equal(readCuisine(params), expected)
    })
})
