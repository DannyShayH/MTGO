import { test } from "node:test"
import assert from "node:assert/strict"
import {
  RESTAURANT_DESCRIPTION_TEXT,
  RESTAURANT_FACTS_TEXT,
  foodRatingFacts,
  formatRatingCount,
} from "../restaurant-facts.ts"

const averages = [
  {
    average: 4.6,
    locale: "da",
    shown: "4,6",
    reason: "EP: Danish uses a decimal comma",
  },
  {
    average: 4.6,
    locale: "en",
    shown: "4.6",
    reason: "EP: English uses a decimal point",
  },
  {
    average: 4,
    locale: "da",
    shown: "4,0",
    reason: "BVA: a whole average keeps its decimal",
  },
] as const
for (const { average, locale, shown, reason } of averages)
  test(reason, () => {
    assert.equal(foodRatingFacts({ average, count: 10 }, locale).average, shown)
  })

const counts = [
  {
    count: 10,
    locale: "da",
    shown: "10",
    reason: "BVA: the fewest public ratings, exact",
  },
  { count: 99, locale: "da", shown: "99", reason: "BVA: 99 is still exact" },
  {
    count: 100,
    locale: "da",
    shown: "100+",
    reason: "BVA: from 100 the count rounds down to tens with a plus",
  },
  {
    count: 101,
    locale: "da",
    shown: "100+",
    reason: "BVA: 101 rounds down, never up",
  },
  {
    count: 129,
    locale: "en",
    shown: "120+",
    reason: "EP: 129 rounds down to 120+",
  },
  {
    count: 1234,
    locale: "da",
    shown: "1.230+",
    reason: "EP: Danish groups thousands with a point",
  },
  {
    count: 1234,
    locale: "en",
    shown: "1,230+",
    reason: "EP: English groups thousands with a comma",
  },
] as const
for (const { count, locale, shown, reason } of counts)
  test(reason, () => {
    assert.equal(formatRatingCount(count, locale), shown)
  })

test("EP: a screen reader hears one phrase with the exact count", () => {
  const rating = { average: 4.6, count: 124 }
  assert.equal(
    foodRatingFacts(rating, "da").label,
    "Madbedømmelse 4,6 ud af 5 fra 124 kunder",
  )
  assert.equal(
    foodRatingFacts(rating, "en").label,
    "Food rating 4.6 out of 5 from 124 Customers",
  )
  assert.equal(foodRatingFacts(rating, "da").count, "120+")
})

test("EP: without a public rating the Restaurant is new on MTOGO, with no number", () => {
  assert.deepEqual(foodRatingFacts(null, "da"), {
    kind: "new",
    text: "Ny på MTOGO",
  })
  assert.deepEqual(foodRatingFacts(null, "en"), {
    kind: "new",
    text: "New on MTOGO",
  })
})

test("Danish and English have the same texts, none of them blank", () => {
  for (const texts of [RESTAURANT_FACTS_TEXT, RESTAURANT_DESCRIPTION_TEXT]) {
    assert.deepEqual(Object.keys(texts.da).sort(), Object.keys(texts.en).sort())
    for (const locale of ["da", "en"] as const)
      for (const text of Object.values(texts[locale]))
        assert.ok(text.trim().length > 0)
  }
})
