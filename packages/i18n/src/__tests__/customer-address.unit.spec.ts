import assert from "node:assert/strict"
import test from "node:test"

import {
  findCustomerAddressProblem,
  validateCustomerAddress,
} from "../customer-address.ts"

const validAddress = {
  first_name: "Maja",
  last_name: "Jensen",
  address_1: "Testvej 12A",
  postal_code: "2100",
  city: "København",
  country_code: "dk",
  phone: "+45 12 34 56 78",
}

const cases = [
  {
    address: validAddress,
    expected: null,
    reason: "EP: complete Danish address",
  },
  {
    address: { ...validAddress, first_name: "" },
    expected: "customer_address_name_required",
    reason: "EP: missing name",
  },
  {
    address: { ...validAddress, city: "  " },
    expected: "customer_address_city_required",
    reason: "EP: whitespace-only city",
  },
  {
    address: { ...validAddress, address_1: "Testvej" },
    expected: "customer_address_street_required",
    reason: "EP: street without house number",
  },
  {
    address: { ...validAddress, address_1: "12" },
    expected: "customer_address_street_required",
    reason: "EP: house number without street",
  },
  {
    address: { ...validAddress, postal_code: "999" },
    expected: "customer_address_postal_code_invalid",
    reason: "BVA: one digit below four-digit boundary",
  },
  {
    address: { ...validAddress, postal_code: "21000" },
    expected: "customer_address_postal_code_invalid",
    reason: "BVA: one digit above four-digit boundary",
  },
  {
    address: { ...validAddress, postal_code: "21A0" },
    expected: "customer_address_postal_code_invalid",
    reason: "EP: non-digit postal code",
  },
  {
    address: { ...validAddress, country_code: "se" },
    expected: "customer_address_country_invalid",
    reason: "EP: non-Danish delivery country",
  },
  {
    address: { ...validAddress, phone: "12 34 56" },
    expected: "customer_address_phone_invalid",
    reason: "BVA: six digits without a country code",
  },
  {
    address: { ...validAddress, phone: "+999 12 34 56 78" },
    expected: "customer_address_phone_invalid",
    reason: "EP: reserved country code",
  },
  {
    address: { ...validAddress, first_name: "Bo", last_name: "Ng" },
    expected: null,
    reason: "BVA: two-letter names at the minimum",
  },
  {
    address: { ...validAddress, first_name: "m" },
    expected: "customer_address_name_invalid",
    reason: "BVA: a one-letter name below the minimum",
  },
  {
    address: { ...validAddress, city: "Ry" },
    expected: null,
    reason: "BVA: a two-letter town at the minimum",
  },
  {
    address: { ...validAddress, city: "K" },
    expected: "customer_address_city_invalid",
    reason: "BVA: a one-letter city below the minimum",
  },
  {
    address: { ...validAddress, address_1: "R 12" },
    expected: "customer_address_street_required",
    reason: "BVA: a one-letter street name below the minimum",
  },
  {
    address: { ...validAddress, address_1: "Ny 3" },
    expected: null,
    reason: "BVA: a two-letter street name at the minimum",
  },
  {
    address: { ...validAddress, phone: "22 94 94 11" },
    expected: null,
    reason: "EP: eight Danish digits without +45",
  },
  {
    address: {
      ...validAddress,
      first_name: "Zoë-Marie",
      last_name: "O'Brien Ðặng",
    },
    expected: null,
    reason: "EP: accents, hyphen, apostrophe and non-Danish letters",
  },
  {
    address: { ...validAddress, first_name: "a".repeat(100) },
    expected: null,
    reason: "BVA: a name at the 100-character limit",
  },
  {
    address: { ...validAddress, last_name: "a".repeat(101) },
    expected: "customer_address_name_invalid",
    reason: "BVA: one character over the name limit",
  },
  {
    address: { ...validAddress, first_name: "<script>" },
    expected: "customer_address_name_invalid",
    reason: "EP: markup in a name",
  },
  {
    address: { ...validAddress, last_name: "J3ns3n" },
    expected: "customer_address_name_invalid",
    reason: "EP: digits in a name",
  },
  {
    address: { ...validAddress, first_name: "--" },
    expected: "customer_address_name_invalid",
    reason: "EP: a name without a letter",
  },
  {
    address: { ...validAddress, city: "Kgs. Lyngby" },
    expected: null,
    reason: "EP: a city with a period",
  },
  {
    address: { ...validAddress, city: "<img src=x onerror=alert(1)>" },
    expected: "customer_address_city_invalid",
    reason: "EP: markup in a city",
  },
  {
    address: { ...validAddress, city: "a".repeat(101) },
    expected: "customer_address_city_invalid",
    reason: "BVA: one character over the city limit",
  },
  {
    address: { ...validAddress, address_1: `Testvej 12<script>` },
    expected: "customer_address_street_required",
    reason: "EP: markup in the street",
  },
  {
    address: { ...validAddress, address_1: `${"a".repeat(150)} 12` },
    expected: "customer_address_street_required",
    reason: "BVA: a street over the 150-character limit",
  },
  {
    address: { ...validAddress, address_2: "1. tv", company: "Café & Co." },
    expected: null,
    reason: "EP: apartment and company with ordinary punctuation",
  },
  {
    address: { ...validAddress, address_2: "1. tv\u0000" },
    expected: "customer_address_details_invalid",
    reason: "EP: a control character in the apartment",
  },
  {
    address: { ...validAddress, company: "<b>Firma</b>" },
    expected: "customer_address_details_invalid",
    reason: "EP: markup in the company",
  },
  {
    address: { ...validAddress, company: "a".repeat(101) },
    expected: "customer_address_details_invalid",
    reason: "BVA: one character over the company limit",
  },
] as const

for (const row of cases) {
  test(`validates address input (${row.reason})`, () => {
    assert.equal(validateCustomerAddress(row.address), row.expected, row.reason)
  })
}

for (const row of [
  { address: { ...validAddress, first_name: "<x>" }, field: "first_name" },
  { address: { ...validAddress, last_name: "" }, field: "last_name" },
  { address: { ...validAddress, address_2: "<x>" }, field: "address_2" },
  { address: { ...validAddress, company: "<x>" }, field: "company" },
  { address: { ...validAddress, province: "<x>" }, field: "province" },
  { address: { ...validAddress, city: "<x>" }, field: "city" },
  { address: { ...validAddress, phone: "1" }, field: "phone" },
]) {
  test(`names the field of an address problem (${row.field})`, () => {
    assert.equal(findCustomerAddressProblem(row.address)?.field, row.field)
  })
}
