import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Locale } from "@dtc/i18n"
import { dishLineName, type DishLine } from "../dish-line-name.ts"

const bought = {
  da: "Frikadeller med kartoffelsalat",
  en: "Danish meatballs with potato salad",
}
const menu = {
  dishes: {
    variant_meatballs: { name: { da: "Frikadeller", en: "Meatballs" } },
  },
}

// #288: Medusa's line titles hold the English name only, so a Danish
// Customer must see the names MTOGO keeps in both languages wherever it has
// them. Decision table: names as bought → menu names → product title → title.
describe("the dish name on a basket, checkout or Order line", () => {
  const examples: {
    reason: string
    line: DishLine
    locale: Locale
    shown: string
  }[] = [
    {
      reason: "DT R1: an Order line shows the Danish name it was bought under",
      line: {
        variant_id: "variant_meatballs",
        dish_name: bought,
        product_title: bought.en,
      },
      locale: "da",
      shown: "Frikadeller med kartoffelsalat",
    },
    {
      reason: "DT R1: an Order line shows the English name it was bought under",
      line: {
        variant_id: "variant_meatballs",
        dish_name: bought,
        product_title: bought.en,
      },
      locale: "en",
      shown: "Danish meatballs with potato salad",
    },
    {
      reason: "DT R2: a basket line shows the Danish name on the menu",
      line: { variant_id: "variant_meatballs", product_title: "Meatballs" },
      locale: "da",
      shown: "Frikadeller",
    },
    {
      reason:
        "DT R3: an Order placed before names were saved shows Medusa's product title",
      line: {
        variant_id: "variant_gone",
        dish_name: null,
        product_title: "Meatballs",
        title: "Regular",
      },
      locale: "da",
      shown: "Meatballs",
    },
    {
      reason: "DT R4: a line without a product title shows its own title",
      line: { variant_id: null, product_title: null, title: "Regular" },
      locale: "da",
      shown: "Regular",
    },
    {
      reason: "DT R5: a line with no name at all shows nothing",
      line: { variant_id: null },
      locale: "da",
      shown: "",
    },
  ]
  for (const { reason, line, locale, shown } of examples)
    it(reason, () => assert.equal(dishLineName(line, locale, menu), shown))
})
