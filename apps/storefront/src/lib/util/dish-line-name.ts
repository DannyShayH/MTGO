import type { Locale } from "@dtc/i18n"

type Bilingual = { da: string; en: string }

/** A cart or Order line; Order lines carry `dish_name`, saved at placement. */
export type DishLine = {
  variant_id?: string | null
  dish_name?: Bilingual | null
  product_title?: string | null
  title?: string | null
}

/** The current menu's dish names by variant, as `retrieveBasketDishes` reads them. */
type MenuNames = { dishes: Record<string, { name: Bilingual }> }

/**
 * The name a basket, checkout or Order line shows, in the Customer's
 * language (#288). Medusa's own line titles hold the English name only, so
 * they are the last resort: an Order line's names as bought come first, then
 * the dish's names on the current menu, which only a basket should pass.
 */
export const dishLineName = (
  line: DishLine,
  locale: Locale,
  menu?: MenuNames | null,
): string =>
  line.dish_name?.[locale] ??
  (line.variant_id ? menu?.dishes[line.variant_id]?.name[locale] : null) ??
  line.product_title ??
  line.title ??
  ""
