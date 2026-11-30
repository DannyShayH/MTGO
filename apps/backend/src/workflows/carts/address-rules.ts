/**
 * The Store API rule for an address sent to a cart. The storefront checks the
 * full Danish address before it saves (`@dtc/i18n` `validateCustomerAddress`);
 * this rule makes a direct API caller meet the same limits, so stored
 * addresses stay plain, bounded text a courier can read. Every screen escapes
 * what it renders; this is not a replacement for that. Completeness is checked
 * at placement (`validate-reviewed-checkout.ts`), so a partial address passes.
 * The codes are the storefront's, so it explains them on the right field.
 */

/** The refusal codes, which the API error handler keeps as stable codes. */
export const CART_ADDRESS_PROBLEM_CODES = [
  "customer_address_name_invalid",
  "customer_address_street_required",
  "customer_address_details_invalid",
  "customer_address_postal_code_invalid",
  "customer_address_city_invalid",
  "customer_address_phone_invalid",
] as const

export type CartAddressProblemCode = (typeof CART_ADDRESS_PROBLEM_CODES)[number]

export type CartAddressProblem = {
  code: CartAddressProblemCode
  field: string
}

/** The longest name, city, apartment, company or region accepted. */
export const ADDRESS_TEXT_MAX_LENGTH = 100
/** The shortest name, town or street name accepted. */
export const NAME_MIN_LENGTH = 2
/** The longest street and house number accepted. */
export const ADDRESS_STREET_MAX_LENGTH = 150

/**
 * Letters of any script, with the spaces, hyphens, apostrophes and periods
 * names and towns use ("O'Brien", "Kgs. Lyngby"), from 2 characters: "Bo",
 * "Ng" and the town "Ry" pass, "m" does not.
 */
const NAME_LIKE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u
/** Control characters and angle brackets have no place in an address. */
const UNSAFE_TEXT = /[\p{Cc}<>]/u
/** The phone rule the storefront uses: an international number. */
const PHONE = /^\+[1-9]\d{7,14}$/

type Check = (value: string) => boolean

/** A person's name or a town, as the address rule accepts it. */
export const isNameLike: Check = (value) =>
  value.length >= NAME_MIN_LENGTH &&
  value.length <= ADDRESS_TEXT_MAX_LENGTH &&
  NAME_LIKE.test(value)
/** Short free text without control characters or angle brackets. */
export const safeText =
  (max: number): Check =>
  (value) =>
    value.length <= max && !UNSAFE_TEXT.test(value)

/** Each field the rule knows, with its check and refusal, in form order. */
const FIELD_RULES: [string, Check, CartAddressProblemCode][] = [
  ["first_name", isNameLike, "customer_address_name_invalid"],
  ["last_name", isNameLike, "customer_address_name_invalid"],
  [
    "address_1",
    safeText(ADDRESS_STREET_MAX_LENGTH),
    "customer_address_street_required",
  ],
  [
    "address_2",
    safeText(ADDRESS_TEXT_MAX_LENGTH),
    "customer_address_details_invalid",
  ],
  [
    "company",
    safeText(ADDRESS_TEXT_MAX_LENGTH),
    "customer_address_details_invalid",
  ],
  [
    "postal_code",
    (value) => /^\d{4}$/.test(value),
    "customer_address_postal_code_invalid",
  ],
  ["city", isNameLike, "customer_address_city_invalid"],
  [
    "province",
    safeText(ADDRESS_TEXT_MAX_LENGTH),
    "customer_address_details_invalid",
  ],
  [
    "phone",
    (value) =>
      PHONE.test(value.replace(/[\s()-]/g, "")) && !value.includes("+999"),
    "customer_address_phone_invalid",
  ],
]

/**
 * The first problem with the address fields a request sends, or null. An
 * absent or empty field is not checked; a value that is not text is refused.
 */
export function findCartAddressProblem(
  address: Record<string, unknown>,
): CartAddressProblem | null {
  for (const [field, check, code] of FIELD_RULES) {
    const value = address[field]
    if (value === undefined || value === null) continue
    if (typeof value !== "string") return { code, field }
    const text = value.trim()
    if (text && !check(text)) return { code, field }
  }
  return null
}
