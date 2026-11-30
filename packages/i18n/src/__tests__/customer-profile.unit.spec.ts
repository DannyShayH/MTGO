import assert from "node:assert/strict"
import test from "node:test"

import {
  nationalPhoneOf,
  normalizeCustomerPhone,
  validateCustomerName,
  validateCustomerPhone,
} from "../customer-profile.ts"

const nameCases = [
  {
    reason: "EP: missing first name",
    firstName: "",
    lastName: "Jensen",
    expected: "customer_name_required",
  },
  {
    reason: "EP: whitespace-only first name",
    firstName: "  ",
    lastName: "Jensen",
    expected: "customer_name_required",
  },
  {
    reason: "EP: whitespace-only last name",
    firstName: "Maja",
    lastName: "  ",
    expected: "customer_name_required",
  },
  {
    reason: "EP: two nonblank names",
    firstName: "Maja",
    lastName: "Jensen",
    expected: null,
  },
  {
    reason: "BVA: two-letter names at the minimum",
    firstName: "Bo",
    lastName: "Ng",
    expected: null,
  },
  {
    reason: "BVA: a one-letter name below the minimum",
    firstName: "m",
    lastName: "Jensen",
    expected: "customer_name_invalid",
  },
] as const

for (const row of nameCases) {
  test(`validates names (${row.reason})`, () => {
    assert.equal(
      validateCustomerName(row.firstName, row.lastName),
      row.expected,
    )
  })
}

const phoneCases = [
  {
    reason: "EP: Danish international display format",
    value: "+45 12 34 56 78",
    expected: null,
  },
  {
    reason: "EP: international display format with punctuation",
    value: "+1 (202) 555-0147",
    expected: null,
  },
  {
    reason: "EP: eight Danish digits without +45",
    value: "22 94 94 11",
    expected: null,
  },
  {
    reason: "EP: Danish number written with 0045",
    value: "0045 22949411",
    expected: null,
  },
  {
    reason: "BVA: nine digits after +45",
    value: "+45 22 94 94 111",
    expected: "customer_phone_invalid",
  },
  {
    reason: "BVA: seven Danish digits",
    value: "2294941",
    expected: "customer_phone_invalid",
  },
  {
    reason: "BVA: country code without subscriber number",
    value: "+45",
    expected: "customer_phone_invalid",
  },
  {
    reason: "EP: unassigned country code",
    value: "+999 12 34 56 78",
    expected: "customer_phone_invalid",
  },
] as const

for (const row of phoneCases) {
  test(`validates phone numbers (${row.reason})`, () => {
    assert.equal(validateCustomerPhone(row.value), row.expected)
  })
}

const normalizedCases = [
  { value: "22 94 94 11", expected: "+4522949411" },
  { value: "0045 22 94 94 11", expected: "+4522949411" },
  { value: "+45 22 94 94 11", expected: "+4522949411" },
  { value: "+46 70 123 45 67", expected: "+46701234567" },
  { value: "", expected: "" },
] as const

for (const row of normalizedCases) {
  test(`stores a phone in international form (${row.value || "empty"})`, () => {
    assert.equal(normalizeCustomerPhone(row.value), row.expected)
  })
}

const nationalCases = [
  { value: "+4522949411", expected: "22949411" },
  { value: "+45 22 94 94 11", expected: "22 94 94 11" },
  { value: "+46701234567", expected: "+46701234567" },
  { value: null, expected: "" },
] as const

for (const row of nationalCases) {
  test(`shows a Danish phone without +45 (${row.value})`, () => {
    assert.equal(nationalPhoneOf(row.value), row.expected)
  })
}
