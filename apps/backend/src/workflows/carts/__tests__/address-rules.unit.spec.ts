import { findCartAddressProblem } from "../address-rules"

const valid = {
  first_name: "Maja",
  last_name: "Jensen",
  address_1: "Testvej 12A",
  address_2: "",
  company: "",
  postal_code: "2100",
  city: "København Ø",
  province: "",
  country_code: "dk",
  phone: "+45 12 34 56 78",
}

describe("findCartAddressProblem", () => {
  it.each([
    { address: valid, expected: null, why: "EP: a complete Danish address" },
    {
      address: { country_code: "dk" },
      expected: null,
      why: "EP: a partial address; completeness is checked at placement",
    },
    {
      address: { first_name: "Bo", last_name: "Ng", city: "Ry" },
      expected: null,
      why: "BVA: two-letter names and town at the minimum",
    },
    {
      address: { first_name: "m" },
      expected: { code: "customer_address_name_invalid", field: "first_name" },
      why: "BVA: a one-letter name below the minimum",
    },
    {
      address: { city: "K" },
      expected: { code: "customer_address_city_invalid", field: "city" },
      why: "BVA: a one-letter city below the minimum",
    },
    {
      address: { first_name: "Zoë-Marie", last_name: "O'Brien Ðặng" },
      expected: null,
      why: "EP: accents, hyphen, apostrophe and non-Danish letters",
    },
    {
      address: { first_name: "a".repeat(100) },
      expected: null,
      why: "BVA: a name at the 100-character limit",
    },
    {
      address: { last_name: "a".repeat(101) },
      expected: { code: "customer_address_name_invalid", field: "last_name" },
      why: "BVA: one character over the name limit",
    },
    {
      address: { first_name: "<script>alert(1)</script>" },
      expected: { code: "customer_address_name_invalid", field: "first_name" },
      why: "EP: markup in a name",
    },
    {
      address: { first_name: "J3ns3n" },
      expected: { code: "customer_address_name_invalid", field: "first_name" },
      why: "EP: digits in a name",
    },
    {
      address: { address_1: "Testvej 12<script>" },
      expected: {
        code: "customer_address_street_required",
        field: "address_1",
      },
      why: "EP: markup in the street",
    },
    {
      address: { address_1: "a".repeat(151) },
      expected: {
        code: "customer_address_street_required",
        field: "address_1",
      },
      why: "BVA: one character over the street limit",
    },
    {
      address: { company: "Café & Co.", address_2: "1. tv" },
      expected: null,
      why: "EP: apartment and company with ordinary punctuation",
    },
    {
      address: { address_2: "1. tv\u0000" },
      expected: {
        code: "customer_address_details_invalid",
        field: "address_2",
      },
      why: "EP: a control character in the apartment",
    },
    {
      address: { company: "a".repeat(101) },
      expected: { code: "customer_address_details_invalid", field: "company" },
      why: "BVA: one character over the company limit",
    },
    {
      address: { province: "<b>x</b>" },
      expected: { code: "customer_address_details_invalid", field: "province" },
      why: "EP: markup in the region",
    },
    {
      address: { postal_code: "21000" },
      expected: {
        code: "customer_address_postal_code_invalid",
        field: "postal_code",
      },
      why: "BVA: a five-digit postcode",
    },
    {
      address: { city: "<img src=x onerror=alert(1)>" },
      expected: { code: "customer_address_city_invalid", field: "city" },
      why: "EP: markup in a city",
    },
    {
      address: { phone: "<script>" },
      expected: { code: "customer_address_phone_invalid", field: "phone" },
      why: "EP: a phone that is not a number",
    },
    {
      address: { first_name: 42 },
      expected: { code: "customer_address_name_invalid", field: "first_name" },
      why: "EP: a value that is not text",
    },
  ])("$why", ({ address, expected }) => {
    expect(findCartAddressProblem(address)).toEqual(expected)
  })
})
