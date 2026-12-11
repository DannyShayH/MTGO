import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { dishesPath, dishRefusalOf, isStaffMenu } from "../dish-request.ts"

describe("the backend route of the dishes", () => {
  it("EP: without a dish it is the Restaurant's list, with the id escaped", () =>
    assert.equal(dishesPath("rest/1"), "/partner/restaurants/rest%2F1/dishes"))
  it("EP: with a dish it is that dish, with the id escaped", () =>
    assert.equal(
      dishesPath("rest_1", "dish/1"),
      "/partner/restaurants/rest_1/dishes/dish%2F1",
    ))
})

describe("what a refused dish request tells the form", () => {
  const dish = { id: "dish_1", revision: 2 }
  const cases: { reason: string; body: unknown; expected: object }[] = [
    {
      reason: "EP: a known code is kept, with the dish as it is now",
      body: { code: "dish_stale", dish },
      expected: { error: "dish_stale", dish },
    },
    {
      reason: "EP: a known code without a dish",
      body: { code: "dish_stale" },
      expected: { error: "dish_stale", dish: undefined },
    },
    {
      reason: "EP: an unknown code is not passed on",
      body: { code: "database_down" },
      expected: { error: "unknown_error", dish: undefined },
    },
    {
      reason: "EP: an unreadable answer",
      body: null,
      expected: { error: "unknown_error", dish: undefined },
    },
    {
      reason: "EP: an answer that is text",
      body: "Bad gateway",
      expected: { error: "unknown_error", dish: undefined },
    },
  ]
  for (const { reason, body, expected } of cases)
    it(reason, () => assert.deepEqual(dishRefusalOf(body), expected))
})

describe("whether a success carries the menu", () => {
  const cases: { reason: string; body: unknown; expected: boolean }[] = [
    {
      reason: "BVA: no categories yet",
      body: { categories: [] },
      expected: true,
    },
    { reason: "EP: no categories list", body: {}, expected: false },
    {
      reason: "EP: categories that are no list",
      body: { categories: "none" },
      expected: false,
    },
    { reason: "EP: an unreadable answer", body: undefined, expected: false },
  ]
  for (const { reason, body, expected } of cases)
    it(reason, () => assert.equal(isStaffMenu(body), expected))
})
