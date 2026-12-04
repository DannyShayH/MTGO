import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isEmailAddress } from "../email-address.ts"

// The checkout accepts and refuses the same addresses as its earlier pattern
// /^[^\s@]+@[^\s@]+\.[^\s@]+$/ (#325).
describe("an email address an agent gives at checkout", () => {
  for (const { address, expected, reason } of [
    {
      address: "kunde@example.dk",
      expected: true,
      reason: "EP: an ordinary address",
    },
    {
      address: "a@b.c",
      expected: true,
      reason: "BVA: one character in each part",
    },
    {
      address: "x.y@mail.co.uk",
      expected: true,
      reason: "EP: dots in the local part and several in the domain",
    },
    {
      address: "a@b.c.",
      expected: true,
      reason: "BVA: a trailing dot after a dot with text on both sides",
    },
    { address: "", expected: false, reason: "BVA: empty" },
    { address: "kunde", expected: false, reason: "EP: no @" },
    {
      address: "@example.dk",
      expected: false,
      reason: "BVA: nothing before the @",
    },
    { address: "kunde@", expected: false, reason: "BVA: nothing after the @" },
    { address: "kunde@example", expected: false, reason: "EP: no dot" },
    {
      address: "kunde@.dk",
      expected: false,
      reason: "BVA: the domain starts with its dot",
    },
    {
      address: "kunde@example.",
      expected: false,
      reason: "BVA: the domain's only dot is its last character",
    },
    { address: "kunde@@example.dk", expected: false, reason: "EP: two @" },
    {
      address: "ku nde@example.dk",
      expected: false,
      reason: "EP: whitespace in the local part",
    },
    {
      address: "kunde@exa mple.dk",
      expected: false,
      reason: "EP: whitespace in the domain",
    },
  ])
    it(`${reason}: ${JSON.stringify(address)}`, () => {
      assert.equal(isEmailAddress(address), expected)
    })
})
