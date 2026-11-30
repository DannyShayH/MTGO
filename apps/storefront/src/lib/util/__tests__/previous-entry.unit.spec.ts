import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { previousEntryIs, type NavigationHistory } from "../previous-entry.ts"

const origin = "https://mtogo.example"
const history = (urls: string[], index: number): NavigationHistory => ({
  currentEntry: { index },
  entries: () => urls.map((url) => ({ url })),
})

describe("previousEntryIs", () => {
  it("is true when the previous page is the link's page, query included", () => {
    const tab = history(
      [`${origin}/dk?postal_code=2200`, `${origin}/dk/restaurants/res_1`],
      1,
    )
    assert.equal(previousEntryIs("/dk?postal_code=2200", tab, origin), true)
  })

  it("is false for another page, or the same page with another location", () => {
    const tab = history(
      [`${origin}/dk/cart`, `${origin}/dk/restaurants/res_1`],
      1,
    )
    assert.equal(previousEntryIs("/dk", tab, origin), false)
    const other = history([`${origin}/dk?town=Valby`, `${origin}/dk/x`], 1)
    assert.equal(previousEntryIs("/dk?postal_code=2200", other, origin), false)
  })

  it("is false on the tab's first page or without the Navigation API", () => {
    assert.equal(
      previousEntryIs("/dk", history([`${origin}/dk`], 0), origin),
      false,
    )
    assert.equal(previousEntryIs("/dk", undefined, origin), false)
  })
})
