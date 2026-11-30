import { publicFoodRatings } from "../public-food-rating"

/** Grouped Feedback rows as the module's food-rating query returns them. */
const rows = (restaurant_id: string, ratings: Record<number, number>) =>
  Object.entries(ratings).map(([food_rating, count]) => ({
    restaurant_id,
    food_rating: Number(food_rating),
    count: String(count),
  }))

describe("publicFoodRatings", () => {
  it.each<{
    ratings: Record<number, number>
    shown: { average: number; count: number } | null
    reason: string
  }>([
    {
      ratings: { 5: 8, 4: 3, 3: 1 },
      shown: { average: 4.6, count: 12 },
      reason: "EP: mixed ratings average to one decimal (55 / 12 = 4.58)",
    },
    {
      ratings: {},
      shown: null,
      reason: "EP: no Feedback is no rating, never zero",
    },
    {
      ratings: { 5: 9 },
      shown: null,
      reason:
        "BVA: 9 ratings show no number, so one early rating does not define a Restaurant",
    },
    {
      ratings: { 2: 10 },
      shown: { average: 2, count: 10 },
      reason: "BVA: 10 ratings make the number public, low or high",
    },
    {
      ratings: { 5: 10, 4: 1 },
      shown: { average: 4.9, count: 11 },
      reason: "BVA: 11 ratings stay public",
    },
  ])("$reason", ({ ratings, shown }) => {
    expect(
      publicFoodRatings(rows("res_a", ratings), ["res_a"]).get("res_a"),
    ).toEqual(shown)
  })

  it("rates each listed Restaurant from its own rows only", () => {
    const ratings = publicFoodRatings(
      [...rows("res_a", { 5: 10 }), ...rows("res_b", { 1: 10 })],
      ["res_a", "res_b", "res_c"],
    )
    expect(Object.fromEntries(ratings)).toEqual({
      res_a: { average: 5, count: 10 },
      res_b: { average: 1, count: 10 },
      res_c: null,
    })
  })
})
