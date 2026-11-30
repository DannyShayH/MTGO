import { formatText } from "./format.ts"
import type { Locale } from "./locale.ts"

/**
 * The facts line under a Restaurant's name on the Customer menu and the
 * homepage card (#284). The rating is the food rating only, over the last 12
 * months, shown from 10 ratings; below that the Restaurant is new on MTOGO.
 */
export const RESTAURANT_FACTS_TEXT = {
  da: {
    new_on_mtogo: "Ny på MTOGO",
    food_rating_label: "Madbedømmelse {average} ud af 5 fra {count} kunder",
    facts: "Fakta om restauranten",
  },
  en: {
    new_on_mtogo: "New on MTOGO",
    food_rating_label: "Food rating {average} out of 5 from {count} Customers",
    facts: "About the Restaurant",
  },
} as const

/**
 * The partner app's description editor (#284): the Danish and English
 * sentence Customers read under the Restaurant's name.
 */
export const RESTAURANT_DESCRIPTION_TEXT = {
  da: {
    heading: "Beskrivelse",
    note: "Én kort sætning om jeres mad. Kunderne ser den under navnet på menuen. Uden engelsk tekst vises den danske.",
    danish: "Dansk",
    english: "Engelsk",
    count: "{count} af {max} tegn",
    over: "{count} tegn for mange",
    save: "Gem beskrivelse",
    saving: "Gemmer…",
    saved: "Gemt. Menuen viser det ved næste besøg.",
  },
  en: {
    heading: "Description",
    note: "One short sentence about your food. Customers see it under your name on the menu. Without English text, the Danish is shown.",
    danish: "Danish",
    english: "English",
    count: "{count} of {max} characters",
    over: "{count} characters too many",
    save: "Save description",
    saving: "Saving…",
    saved: "Saved. The menu shows it on the next visit.",
  },
} as const

/** The most characters one description may have, as the backend checks it. */
export const RESTAURANT_DESCRIPTION_MAX_LENGTH = 160

/** A Restaurant's public food rating as the store API returns it. */
export type PublicFoodRating = { average: number; count: number } | null

const numberFormat = (locale: Locale, digits?: number) =>
  new Intl.NumberFormat(locale === "da" ? "da-DK" : "en-GB", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

/**
 * How many ratings the average rests on, as delivery apps show it: exact below
 * 100, then rounded down to tens with a plus ("120+"), so it never overstates.
 */
export function formatRatingCount(count: number, locale: Locale) {
  if (count < 100) return numberFormat(locale).format(count)
  return `${numberFormat(locale).format(Math.floor(count / 10) * 10)}+`
}

/**
 * The rating part of the facts line: the average with one decimal, the
 * rounded count and one phrase for screen readers with the exact count; or
 * "New on MTOGO" without a public rating.
 */
export function foodRatingFacts(rating: PublicFoodRating, locale: Locale) {
  const text = RESTAURANT_FACTS_TEXT[locale]
  if (!rating) return { kind: "new" as const, text: text.new_on_mtogo }
  const average = numberFormat(locale, 1).format(rating.average)
  return {
    kind: "rated" as const,
    average,
    count: formatRatingCount(rating.count, locale),
    label: formatText(text.food_rating_label, {
      average,
      count: numberFormat(locale).format(rating.count),
    }),
  }
}
