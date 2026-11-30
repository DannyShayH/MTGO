import type { Locale } from "./locale.ts"

/**
 * The fixed cuisine list a Restaurant chooses from (#279), in the order the
 * homepage chips show them: the most asked-for first. The codes are API
 * codes; the backend keeps the same list to refuse anything else
 * (`apps/backend/src/workflows/restaurants/cuisines.ts`), so a new cuisine is
 * added in both places.
 */
export const CUISINE_CODES = [
  "pizza",
  "burger",
  "sushi",
  "asian",
  "thai",
  "indian",
  "italian",
  "middle_eastern",
  "mediterranean",
  "latin_american",
  "danish",
  "seafood",
  "grill",
  "vegetarian",
  "african",
  "cafe",
] as const

export type CuisineCode = (typeof CUISINE_CODES)[number]

export const isCuisineCode = (value: unknown): value is CuisineCode =>
  CUISINE_CODES.includes(value as CuisineCode)

/** Known codes once each, in the list's order; anything else is left out. */
export const orderCuisines = (codes: readonly string[]): CuisineCode[] =>
  CUISINE_CODES.filter((code) => codes.includes(code))

export const CUISINE_NAMES: Record<Locale, Record<CuisineCode, string>> = {
  da: {
    pizza: "Pizza",
    burger: "Burger",
    sushi: "Sushi",
    asian: "Asiatisk",
    thai: "Thai",
    indian: "Indisk",
    italian: "Italiensk",
    middle_eastern: "Mellemøstligt",
    mediterranean: "Middelhavet",
    latin_american: "Latinamerikansk",
    danish: "Dansk",
    seafood: "Fisk og skaldyr",
    grill: "Grill",
    vegetarian: "Vegetar",
    african: "Afrikansk",
    cafe: "Café",
  },
  en: {
    pizza: "Pizza",
    burger: "Burgers",
    sushi: "Sushi",
    asian: "Asian",
    thai: "Thai",
    indian: "Indian",
    italian: "Italian",
    middle_eastern: "Middle Eastern",
    mediterranean: "Mediterranean",
    latin_american: "Latin American",
    danish: "Danish",
    seafood: "Seafood",
    grill: "Grill",
    vegetarian: "Vegetarian",
    african: "African",
    cafe: "Café",
  },
}

type CuisineText = Record<
  | "filter_label"
  | "none_title"
  | "none_note"
  | "clear"
  | "partner_heading"
  | "partner_note"
  | "partner_save"
  | "partner_saving"
  | "partner_saved"
  | "partner_none_chosen",
  string
>

/** The homepage chip row and the partner app's cuisine choice. */
export const CUISINE_TEXT: Record<Locale, CuisineText> = {
  da: {
    filter_label: "Køkken",
    none_title: "Ingen restauranter med {cuisine} her",
    none_note: "Prøv et andet køkken, eller vis alle restauranter.",
    clear: "Vis alle køkkener",
    partner_heading: "Køkken",
    partner_note:
      "Vælg det mad, I laver. Kunderne kan finde jer under hvert valg på forsiden.",
    partner_save: "Gem køkken",
    partner_saving: "Gemmer…",
    partner_saved: "Gemt. Forsiden viser det ved næste besøg.",
    partner_none_chosen:
      "Intet valgt: I vises kun, når kunden ikke har valgt et køkken.",
  },
  en: {
    filter_label: "Cuisine",
    none_title: "No Restaurants serve {cuisine} here",
    none_note: "Try another cuisine, or show all Restaurants.",
    clear: "Show all cuisines",
    partner_heading: "Cuisine",
    partner_note:
      "Choose the food you make. Customers find you under each choice on the homepage.",
    partner_save: "Save cuisine",
    partner_saving: "Saving…",
    partner_saved: "Saved. The homepage shows it on the next visit.",
    partner_none_chosen:
      "Nothing chosen: you show only when the Customer has not picked a cuisine.",
  },
}
