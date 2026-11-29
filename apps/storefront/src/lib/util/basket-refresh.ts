/**
 * Whether a basket change made on this page must render the page again in the
 * server action's answer (#266). Only the basket page shows the basket from
 * its server render (lines, count and total). The menu, the header basket and
 * the phone basket bar hold their own state and read the basket again on
 * `CART_UPDATED_EVENT`, so a render there would only repeat the menu, basket
 * and customer reads.
 */
export const basketChangeRefreshesPage = (pathname: string) =>
  /^\/[^/]+\/cart\/?$/.test(pathname)

/**
 * Whether a page that the router showed again must be read from the server
 * again. `shownAt` is the basket version when the page was last shown
 * (undefined the first time), `current` the version now. Basket changes no
 * longer clear the router cache (#266), so Back or Forward could otherwise
 * bring back a menu or basket from before the change.
 */
export const isRestoredPageStale = (
  shownAt: number | undefined,
  current: number,
) => shownAt !== undefined && shownAt < current
