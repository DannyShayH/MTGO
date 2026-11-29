/**
 * The cart fields the basket displays use: lines with their dish and
 * thumbnail, totals and region. `retrieveCart` reads them by default, and the
 * basket actions ask for them on their own answer, so the header basket and
 * the phone basket bar can show it without reading the cart again (#266).
 */
export const BASKET_CART_FIELDS =
  "*items, *region, *items.product, *items.variant, *items.thumbnail, *items.metadata, +items.total, *promotions, +shipping_methods.name"
