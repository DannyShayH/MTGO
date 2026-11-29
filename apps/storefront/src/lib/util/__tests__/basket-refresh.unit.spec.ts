import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  basketChangeRefreshesPage,
  isRestoredPageStale,
} from "../basket-refresh.ts"

// #266: only the basket page shows the basket from its server render, so only
// there does a basket change render the page again in the action's answer.
describe("basketChangeRefreshesPage", () => {
  const examples: { reason: string; pathname: string; isRefreshed: boolean }[] =
    [
      {
        reason: "EP: the basket page",
        pathname: "/dk/cart",
        isRefreshed: true,
      },
      {
        reason: "BVA: the basket page with a trailing slash",
        pathname: "/dk/cart/",
        isRefreshed: true,
      },
      {
        reason: "EP: a Restaurant's menu keeps its own basket state",
        pathname: "/dk/restaurants/rest_01",
        isRefreshed: false,
      },
      {
        reason: "EP: checkout changes no basket lines",
        pathname: "/dk/checkout",
        isRefreshed: false,
      },
      {
        reason: "BVA: a page below the basket page is another page",
        pathname: "/dk/cart/other",
        isRefreshed: false,
      },
      {
        reason: "EP: a product named cart is not the basket page",
        pathname: "/dk/products/cart",
        isRefreshed: false,
      },
      { reason: "EP: the homepage", pathname: "/dk", isRefreshed: false },
    ]
  for (const { reason, pathname, isRefreshed } of examples)
    it(reason, () =>
      assert.equal(basketChangeRefreshesPage(pathname), isRefreshed),
    )
})

// #266: a basket change no longer clears the router cache, so a page that
// Back or Forward restores reads the server again only if the basket changed
// after that page was rendered.
describe("isRestoredPageStale", () => {
  const examples: {
    reason: string
    shownAt: number | undefined
    current: number
    isStale: boolean
  }[] = [
    {
      reason: "EP: a page shown for the first time is fresh",
      shownAt: undefined,
      current: 3,
      isStale: false,
    },
    {
      reason: "BVA: a restored page with no basket change since is fresh",
      shownAt: 3,
      current: 3,
      isStale: false,
    },
    {
      reason: "BVA: one basket change since the page was shown makes it stale",
      shownAt: 3,
      current: 4,
      isStale: true,
    },
    {
      reason: "BVA: the first basket change of the visit makes the page stale",
      shownAt: 0,
      current: 1,
      isStale: true,
    },
  ]
  for (const { reason, shownAt, current, isStale } of examples)
    it(reason, () =>
      assert.equal(isRestoredPageStale(shownAt, current), isStale),
    )
})
