"use client"

import { isRestoredPageStale } from "@lib/util/basket-refresh"
import { currentBasketVersion } from "@lib/util/cart-events"
import { useRouter } from "next/navigation"
import { useEffect } from "react"

/** The basket version each shown page was rendered with, by `bfcacheId`. */
const shownAt = new Map<string, number>()

/**
 * Reads a page that shows the basket from its server render again when Back
 * or Forward brings it back after a basket change. Basket changes no longer
 * clear the router cache (#266), so without this a restored menu or basket
 * would show the basket from before the change. A page from a fresh
 * navigation gets a new `bfcacheId` and is shown as rendered.
 */
export default function RefreshRestoredPage() {
  const router = useRouter()
  const { bfcacheId } = router
  useEffect(() => {
    const current = currentBasketVersion()
    const isStale = isRestoredPageStale(shownAt.get(bfcacheId), current)
    shownAt.set(bfcacheId, current)
    if (isStale) router.refresh()
  }, [bfcacheId, router])
  return null
}
