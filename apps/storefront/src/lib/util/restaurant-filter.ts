import { isCuisineCode, orderCuisines, type CuisineCode } from "@dtc/i18n"

type Filterable = { orderable: boolean; cuisines: readonly string[] }

export type RestaurantFilter = { cuisine?: CuisineCode; openOnly?: boolean }

/**
 * The homepage's client filters (#279): the chosen cuisine and "Open now"
 * narrow the listed Restaurants together. With no cuisine chosen, a
 * Restaurant without one is listed like any other.
 */
export function filterRestaurants<T extends Filterable>(
  items: readonly T[],
  { cuisine, openOnly = false }: RestaurantFilter,
): T[] {
  return items.filter(
    (item) =>
      (!openOnly || item.orderable) &&
      (!cuisine || item.cuisines.includes(cuisine)),
  )
}

/**
 * The chips worth offering: the cuisines of the listed Restaurants, in the
 * fixed list's order, so no chip leads to an empty list. A chosen cuisine
 * the listing lacks (after a location change) stays first, so it can be
 * cleared.
 */
export function listCuisineChips(
  items: readonly Filterable[],
  chosen?: CuisineCode,
): CuisineCode[] {
  const present = orderCuisines(items.flatMap(({ cuisines }) => cuisines))
  return chosen && !present.includes(chosen) ? [chosen, ...present] : present
}

/** The chosen cuisine from the page's search params, when it is on the list. */
export function readCuisine(
  params: Record<string, string | string[] | undefined>,
): CuisineCode | undefined {
  const value = Array.isArray(params.cuisine)
    ? params.cuisine[0]
    : params.cuisine
  return isCuisineCode(value) ? value : undefined
}
