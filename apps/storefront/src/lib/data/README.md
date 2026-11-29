# Storefront data: basket changes and the page render

The server actions in this folder call the Medusa store API with the js-sdk.
This note covers one rule for the basket actions (#266).

## Why a basket change does not render the page again

In a Next.js 16 server action, `updateTag(tag)`, `revalidateTag(tag, { expire: 0 })`,
`revalidatePath`, `refresh()` and setting a cookie all make Next.js render the
current page again and send it with the action's answer. On a Restaurant's
menu that render reads the menu, the basket and the Customer again. On staging
it took about 1.5 s of the 4.5 s an add took (#253).

The menu does not need it. The dish's stepper keeps its own state. The basket
bar and the header basket read the basket again on `CART_UPDATED_EVENT`
(`readBasketCart`, one read per change, #252). So the basket actions
(`addDishToBasket`, `updateLineItem`, `deleteLineItem`, `addToCart`) end with
`settleBasketChange` (`basket-cache.ts`):

- `revalidateTag(<carts tag>, "max")` marks the basket tag without a render.
- `refresh()` is added only when `isPageRefreshed` is set. The stepper and the
  header basket's bin set it on the basket page (`basketChangeRefreshesPage`),
  whose lines and total come from its server render.

The next page still shows the new basket. `retrieveCart` passes a tag but no
`cache` or `revalidate`, so Next.js never keeps the cart in its data cache and
every render reads it from the backend. Keep it that way: with `"max"`, a
cached cart read would serve the old basket to the next page.

Back and Forward reuse pages from the browser's router cache, which a basket
change no longer clears. `RefreshRestoredPage`, on the menu and the basket page,
reads such a page again when the basket changed after it was shown.

Setting a cookie in an action also renders the page, so the first add does not
create the basket. `openBasket` (`src/lib/util/open-basket.ts`) first posts to
the Route Handler `/[countryCode]/cart/open`, which creates the basket and sets
the cart cookie without a render; it returns at once when the cookie is
already there. If it fails, the add creates the basket itself and renders, as
before. The checkout actions (payment, delivery, placing the order) still use
`{ expire: 0 }`, since the checkout shows their result from its server
render.

The menu itself is never cached (ADR-0012). A dish that changed or became
unavailable after it was added is still refused by the revision and price
check before payment (`basket-review.ts`).

## The basket after a change comes with the answer

The basket actions ask the backend for the basket's display fields
(`BASKET_CART_FIELDS`, `cart-fields.ts`) on their own call and return the cart.
`notifyCartUpdated(cart)` hands it to the header basket and the phone basket
bar, so a tap costs one server action instead of the change plus a cart read.
They read the cart themselves only when an event comes without one.

## Measured locally (production build, 5 rounds, medians)

| Basket change                    | Before          | After                                |
| -------------------------------- | --------------- | ------------------------------------ |
| First dish of a new basket       | 745 ms, 84.6 kB | open 222 ms + add 362 ms, 136 B      |
| Add a dish to an existing basket | 533 ms, 87.6 kB | 317 ms, 136 B                        |
| Stepper plus on the menu         | 481 ms, 87.5 kB | 301 ms, 74 B                         |
| Stepper plus on the basket page  | 386 ms, 52.7 kB | 390 ms, 53.0 kB (renders on purpose) |

Locally the page render is cheap, so the first add gains little. On staging
the render took about 1.5 s (#253), which the first add now skips.
