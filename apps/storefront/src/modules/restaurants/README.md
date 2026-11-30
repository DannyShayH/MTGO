# Customer homepage and menu

The first two screens of every Order: the Restaurant list
(`modules/restaurants`) and a Restaurant's menu (`modules/menu`). This note
covers how they show photos, move and respond (#278).

## Photos

The backend returns each cover and dish photo as `{ url, card_url, thumb_url }`
(`lib/util/photo-urls.ts`): stable URLs under the backend's `/photos/`, which
the browser keeps for a year, so a repeat visit downloads no photo again.
`url` is the stored photo, at most 1200 pixels wide; `card_url` is a copy 640
pixels wide, and `thumb_url` a copy 320 pixels wide.

`PhotoWithPlaceholder` (`modules/common`) shows them in three places:

| Kind     | Where                              | Loads                                   |
| -------- | ---------------------------------- | --------------------------------------- |
| `card`   | A homepage card                    | `card_url` only, so at most about 60 KB |
| `banner` | The top of the menu, full width    | `card_url` or `url`, chosen by `srcset` |
| `dish`   | A dish's thumbnail beside its text | `thumb_url` or `card_url`, by `srcset`  |

The first row of cards and the menu banner load at once with
`fetchpriority="high"`; every other photo loads lazily. `width` and `height`
give each photo its shape before it arrives. A photo fades in over 200 ms when
it has loaded. A Restaurant without a cover shows a quiet tile with a plate;
a dish without a photo shows no slot, so its text takes the room instead of
repeating its name in a box.

## Cards and the list

A card leads with its photo, with the text on the page below it. A status
shows only when the Restaurant cannot take Orders, and says why in text; an
open Restaurant has no badge. The cards do not animate in: Customers open
this page many times a day, and the design brief keeps such pages still on
load (only each photo fades in). The skeleton (`app/[countryCode]/(main)/loading.tsx`)
shows the same grid's first screen at each width, so nothing jumps when the
list arrives.

Under its name a card shows one facts line: "★ 4,6" (the food rating, average
only), up to two cuisines and the area, separated by middle dots (#284). A
Restaurant with fewer than 10 food ratings in the last 12 months reads "Ny på
MTOGO" instead of a number. The menu header uses the same line and rules
(`modules/common/components/facts-line` and `food-rating-fact`).

On a phone the search band is compact (its hint is read with the field but
not shown), so the first Restaurants fit on the first screen.

## Menu

The cover runs full width at the top with the Restaurant's name on it.
Between it and the Open/Closed row sits what kind of place it is (#284): the
facts line, "★ 4,6 (120+) · Italiensk · Nørrebro", with the count exact below
100 and rounded down to tens with a plus from 100, and then the Restaurant's
own description (at most 160 characters, `max-w-[60ch]`, never cut). Screen
readers hear the rating as one phrase, "Madbedømmelse 4,6 ud af 5 fra 124
kunder", and skip the star and dots. Without a description there is no line.
It is text only, without a card or motion, so it stays quieter than the
status badge; on a 375 px phone the first dish is still on the first screen. The
categories form one row that scrolls sideways and sticks under the header
(`modules/menu/components/category-nav`). It marks the section in view, and
a category scrolls to its section and moves focus to its heading. Without
JavaScript the categories are plain anchor links.

## Responding on press

The menu page is dynamic, so a card's link does not prefetch it while in
view: that rendered a menu for every card on the screen (#266). `MenuLink`
prefetches it once, when the pointer enters the card, a touch starts or the
link gets focus. For a dynamic page Next loads only up to its loading
skeleton, so a click shows the skeleton at once and the menu follows.

## Motion and transparency

Movement goes through `motion-safe:` or checks `prefers-reduced-motion`:
with reduced motion nothing zooms, slides or scrolls smoothly, and fades
remain. The header and the category row are translucent with a blur; with
`prefers-reduced-transparency` they are solid. The header's blur sits on its
own layer, because a `backdrop-filter` on the header would trap the side
menu's full-screen backdrop inside the bar.

Large headings (24 px and up) use `tracking-heading` from `@dtc/ui`.
