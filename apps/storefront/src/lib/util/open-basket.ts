let opened: Promise<void> | null = null

/**
 * Makes sure the Customer has a basket before the first dish is added, once
 * per tab (#266). The basket is opened by a Route Handler, which sets the
 * cart cookie without rendering the menu again. A failure is not shown: the
 * add then opens the basket itself, as before, and the next add tries again.
 */
export const openBasket = (countryCode: string) =>
  (opened ??= fetch(`/${countryCode}/cart/open`, { method: "POST" }).then(
    (response) => {
      if (!response.ok) opened = null
    },
    () => {
      opened = null
    },
  ))
