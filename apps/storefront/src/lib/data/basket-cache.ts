import "server-only"
import { refresh, revalidateTag } from "next/cache"
import { getCacheTag } from "./cookies"

/**
 * Ends a basket change without rendering the current page again, unless
 * `isPageRefreshed` (only the basket page, `basketChangeRefreshesPage`). The
 * cart read is never kept in Next.js's data cache, so the next page still
 * reads the new basket. Why and what it saves: `README.md` in this folder
 * (#266).
 */
export async function settleBasketChange({
  isPageRefreshed = false,
}: { isPageRefreshed?: boolean } = {}) {
  const tag = await getCacheTag("carts")
  if (tag) revalidateTag(tag, "max")
  if (isPageRefreshed) refresh()
}
