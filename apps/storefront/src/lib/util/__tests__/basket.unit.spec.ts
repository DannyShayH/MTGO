import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { basketVariantIds } from "../basket.ts"

describe("the basket's dish variants (#285)", () => {
  it("EP: lists each variant once, sorted, whatever the line order", () => {
    assert.deepEqual(
      basketVariantIds([
        { variant_id: "variant_b" },
        { variant_id: "variant_a" },
        { variant_id: "variant_b" },
      ]),
      ["variant_a", "variant_b"],
    )
  })

  it("EP: mixed-case ids sort alphabetically in the same order on every runtime (#296)", () => {
    assert.deepEqual(
      basketVariantIds([
        { variant_id: "variant_B" },
        { variant_id: "variant_a" },
        { variant_id: "variant_2" },
        { variant_id: "variant_10" },
      ]),
      ["variant_10", "variant_2", "variant_a", "variant_B"],
    )
  })

  it("EP: leaves out lines without a variant", () => {
    assert.deepEqual(
      basketVariantIds([{ variant_id: null }, {}, { variant_id: "variant_a" }]),
      ["variant_a"],
    )
  })

  it("BVA: an empty or missing basket has no variants", () => {
    assert.deepEqual(basketVariantIds([]), [])
    assert.deepEqual(basketVariantIds(null), [])
  })
})
