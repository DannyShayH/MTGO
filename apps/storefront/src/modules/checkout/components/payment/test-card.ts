/** What the Customer typed into the test card form, as shown. */
export type TestCard = { number: string; expiry: string; code: string }
export type TestCardField = keyof TestCard

export const EMPTY_TEST_CARD: TestCard = { number: "", expiry: "", code: "" }

const TEST_CARD_NUMBER = "4242 4242 4242 4242"

const digitsOf = (value: string, length: number) =>
  value.replace(/\D/g, "").slice(0, length)

/** Groups of four digits, as printed on a card. */
export const formatTestCardNumber = (value: string) =>
  digitsOf(value, 16)
    .replace(/(.{4})/g, "$1 ")
    .trim()

/** `MM/YY`; the slash appears with the first digit of the year. */
export const formatTestCardExpiry = (value: string) => {
  const digits = digitsOf(value, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits
}

export const formatTestCardCode = (value: string) => digitsOf(value, 3)

/** A card that `invalidTestCardField` accepts, for the fill-in button. */
export const exampleTestCard = (now: Date): TestCard => ({
  number: TEST_CARD_NUMBER,
  expiry: `12/${String(now.getFullYear() + 1).slice(-2)}`,
  code: "123",
})

/** A card is valid through the last day of its expiry month. */
const hasExpired = (year: number, month: number, now: Date) =>
  year < now.getFullYear() ||
  (year === now.getFullYear() && month < now.getMonth() + 1)

const isValidExpiry = (expiry: string, now: Date) => {
  const match = /^(0[1-9]|1[0-2])\s*\/\s*(\d{2})$/.exec(expiry)
  return (
    match !== null &&
    !hasExpired(2000 + Number(match[2]), Number(match[1]), now)
  )
}

/** The first field the Customer must correct, or null for a valid test card. */
export function invalidTestCardField(
  { number, expiry, code }: TestCard,
  now: Date,
): TestCardField | null {
  if (number.replace(/\s/g, "") !== TEST_CARD_NUMBER.replace(/\s/g, ""))
    return "number"
  if (!isValidExpiry(expiry, now)) return "expiry"
  return /^\d{3}$/.test(code) ? null : "code"
}
