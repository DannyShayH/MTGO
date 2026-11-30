import { test } from "node:test"
import assert from "node:assert/strict"
import {
  CUISINE_CODES,
  CUISINE_NAMES,
  CUISINE_TEXT,
  isCuisineCode,
  orderCuisines,
} from "../cuisines.ts"

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort()

test("every cuisine has a Danish and an English name, and only listed codes have one", () => {
  for (const locale of ["da", "en"] as const) {
    assert.deepEqual(
      Object.keys(CUISINE_NAMES[locale]).sort(),
      [...CUISINE_CODES].sort(),
    )
    for (const code of CUISINE_CODES)
      assert.ok(CUISINE_NAMES[locale][code].trim(), `${code} in ${locale}`)
  }
  assert.equal(CUISINE_NAMES.da.middle_eastern, "Mellemøstligt")
  assert.equal(CUISINE_NAMES.en.middle_eastern, "Middle Eastern")
  assert.equal(new Set(CUISINE_CODES).size, CUISINE_CODES.length)
})

test("cuisine codes are stable snake_case API codes", () => {
  for (const code of CUISINE_CODES) assert.match(code, /^[a-z]+(_[a-z]+)*$/)
  assert.equal(isCuisineCode("pizza"), true)
  assert.equal(isCuisineCode("Pizza"), false)
  assert.equal(isCuisineCode("free text"), false)
  assert.equal(isCuisineCode(undefined), false)
})

test("cuisines read in the list's order, unknown and repeated codes left out", () => {
  assert.deepEqual(orderCuisines(["thai", "unknown", "pizza", "thai"]), [
    "pizza",
    "thai",
  ])
  assert.deepEqual(orderCuisines([]), [])
})

test("the cuisine texts say the same thing in both languages", () => {
  const da = CUISINE_TEXT.da as Record<string, string>
  const en = CUISINE_TEXT.en as Record<string, string>
  assert.deepEqual(Object.keys(da).sort(), Object.keys(en).sort())
  for (const key of Object.keys(da)) {
    assert.ok(da[key].trim() && en[key].trim(), key)
    assert.deepEqual(placeholders(da[key]), placeholders(en[key]), key)
  }
})
