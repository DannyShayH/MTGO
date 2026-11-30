import { MedusaError } from "@medusajs/framework/utils"

/** A Restaurant's description is one short paragraph (#284). */
export const RESTAURANT_DESCRIPTION_MAX_LENGTH = 160

export const RESTAURANT_DESCRIPTION_TOO_LONG = "restaurant_description_too_long"
export const RESTAURANT_DESCRIPTION_INVALID = "restaurant_description_invalid"

/** Carriage return, line feed and the Unicode line and paragraph separators. */
const LINE_BREAKS = [0x0d, 0x0a, 0x2028, 0x2029].map((code) =>
  String.fromCharCode(code),
)

const refuse = (code: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, code, code)

/**
 * One language's description as stored: trimmed, and `null` when blank, so
 * the menu never shows an empty line. Plain text of at most 160 characters
 * without line breaks; anything else is refused, never cut.
 */
export function normalizeRestaurantDescription(
  text: string | null | undefined,
): string | null {
  const trimmed = text?.trim() ?? ""
  if (!trimmed) return null
  if (LINE_BREAKS.some((character) => trimmed.includes(character)))
    throw refuse(RESTAURANT_DESCRIPTION_INVALID)
  if ([...trimmed].length > RESTAURANT_DESCRIPTION_MAX_LENGTH)
    throw refuse(RESTAURANT_DESCRIPTION_TOO_LONG)
  return trimmed
}

/**
 * The description Customers read, in both languages. A language without its
 * own text shows the other one, as dish names fall back (#284); a Restaurant
 * without either has none.
 */
export function publicDescription(
  da: string | null | undefined,
  en: string | null | undefined,
): { da: string; en: string } | null {
  if (!da && !en) return null
  return { da: (da || en) as string, en: (en || da) as string }
}
