import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  exampleTestCard,
  formatTestCardCode,
  formatTestCardExpiry,
  formatTestCardNumber,
  invalidTestCardField,
  type TestCard,
  type TestCardField,
} from "../test-card.ts"

const now = new Date(2026, 11, 11)

describe("which test card field to correct first", () => {
  const valid: TestCard = {
    number: "4242 4242 4242 4242",
    expiry: "12/26",
    code: "123",
  }
  const cases: {
    reason: string
    card: Partial<TestCard>
    expected: TestCardField | null
  }[] = [
    {
      reason: "BVA: a card expiring this month is valid",
      card: {},
      expected: null,
    },
    {
      reason: "EP: the number is valid without spaces",
      card: { number: "4242424242424242" },
      expected: null,
    },
    {
      reason: "EP: spaces around the slash are fine",
      card: { expiry: "12 / 26" },
      expected: null,
    },
    {
      reason: "EP: an earlier month of a later year is valid",
      card: { expiry: "01/27" },
      expected: null,
    },
    {
      reason: "EP: another card number",
      card: { number: "4000 0000 0000 0002" },
      expected: "number",
    },
    {
      reason: "EP: an empty card",
      card: { number: "", expiry: "", code: "" },
      expected: "number",
    },
    {
      reason: "BVA: expired last month",
      card: { expiry: "11/26" },
      expected: "expiry",
    },
    {
      reason: "EP: expired last year",
      card: { expiry: "12/25" },
      expected: "expiry",
    },
    {
      reason: "BVA: month 0 does not exist",
      card: { expiry: "00/27" },
      expected: "expiry",
    },
    {
      reason: "BVA: month 13 does not exist",
      card: { expiry: "13/27" },
      expected: "expiry",
    },
    {
      reason: "EP: half an expiry",
      card: { expiry: "12" },
      expected: "expiry",
    },
    { reason: "BVA: a two-digit code", card: { code: "12" }, expected: "code" },
    {
      reason: "BVA: a four-digit code",
      card: { code: "1234" },
      expected: "code",
    },
    {
      reason: "DT: the expiry is corrected before the code",
      card: { expiry: "", code: "" },
      expected: "expiry",
    },
  ]
  for (const { reason, card, expected } of cases)
    it(reason, () =>
      assert.equal(invalidTestCardField({ ...valid, ...card }, now), expected),
    )
})

describe("the test card while it is typed", () => {
  for (const { reason, shown, expected } of [
    {
      reason: "BVA: four digits get no trailing space",
      shown: formatTestCardNumber("4242"),
      expected: "4242",
    },
    {
      reason: "BVA: the fifth digit starts a group",
      shown: formatTestCardNumber("42424"),
      expected: "4242 4",
    },
    {
      reason: "BVA: a seventeenth digit is dropped",
      shown: formatTestCardNumber("4242-4242-4242-4242-9"),
      expected: "4242 4242 4242 4242",
    },
    {
      reason: "BVA: two expiry digits get no slash",
      shown: formatTestCardExpiry("12"),
      expected: "12",
    },
    {
      reason: "BVA: the third expiry digit follows a slash",
      shown: formatTestCardExpiry("123"),
      expected: "12/3",
    },
    {
      reason: "BVA: a fifth expiry digit is dropped",
      shown: formatTestCardExpiry("12/345"),
      expected: "12/34",
    },
    {
      reason: "EP: letters and a fourth digit leave the code",
      shown: formatTestCardCode("1a234"),
      expected: "123",
    },
  ])
    it(reason, () => assert.equal(shown, expected))
})

it("fills in a test card that expires at the end of next year", () => {
  assert.deepEqual(exampleTestCard(now), {
    number: "4242 4242 4242 4242",
    expiry: "12/27",
    code: "123",
  })
})
