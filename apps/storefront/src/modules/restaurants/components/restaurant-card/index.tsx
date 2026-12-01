import {
  CUISINE_NAMES,
  CUSTOMER_HOME_TEXT,
  formatText,
  nextOpeningText,
  orderCuisines,
  type Locale,
} from "@dtc/i18n"
import type { PublicRestaurant, SelectedLocation } from "@lib/data/restaurants"
import { FactsLine } from "@modules/common/components/facts-line"
import { FoodRatingFact } from "@modules/common/components/food-rating-fact"
import { PhotoWithPlaceholder } from "@modules/common/components/photo-with-placeholder"
import { clx } from "@modules/common/components/ui"
import MenuLink from "@modules/restaurants/components/menu-link"

/** How much of the selected location this Restaurant's delivery area covers, said honestly. */
function coverageText(
  restaurant: PublicRestaurant,
  location: SelectedLocation | null,
  text: (typeof CUSTOMER_HOME_TEXT)["da"],
) {
  const match = restaurant.delivery_area_match
  if (!location || !match) return null
  if (location.kind === "postal_code")
    return formatText(text.serves_postal_code, {
      postal_code: location.postal_code ?? "",
    })
  if (match.served_postal_codes >= match.location_postal_codes)
    return formatText(text.serves_whole_town, { name: location.name })
  return formatText(text.serves_part_of_town, {
    served: match.served_postal_codes,
    count: match.location_postal_codes,
    name: location.name,
  })
}

/**
 * One Restaurant on the homepage, led by its photo (#278). The whole card
 * opens the menu, with the Restaurant's name as the link, so keyboard and
 * voice users get one target. A status shows only when the Restaurant cannot
 * take Orders, and says why in text; an open card needs no badge.
 */
export default function RestaurantCard({
  restaurant,
  location,
  menuSearch,
  locale,
  priority = false,
}: {
  restaurant: PublicRestaurant
  location: SelectedLocation | null
  menuSearch: string
  locale: Locale
  /** In the first row: its cover loads at once instead of lazily. */
  priority?: boolean
}) {
  const text = CUSTOMER_HOME_TEXT[locale]
  const orderable = restaurant.is_open && restaurant.receiving_new_orders
  // A closed Restaurant with opening hours says when it opens (#274).
  const closedNote = restaurant.next_opening_at
    ? nextOpeningText(locale, restaurant.next_opening_at, new Date())
    : text.closed_note
  const status = orderable
    ? null
    : restaurant.is_open
      ? { label: text.not_receiving, note: text.not_receiving_note }
      : { label: text.closed, note: closedNote }
  const coverage = coverageText(restaurant, location, text)
  const cuisines = orderCuisines(restaurant.cuisines).map(
    (code) => CUISINE_NAMES[locale][code],
  )
  return (
    // No entrance: Customers open this page many times a day (design brief).
    <li
      className="relative flex"
      data-testid="restaurant-card"
      data-restaurant-id={restaurant.id}
      data-open={restaurant.is_open}
    >
      <article className="group flex w-full flex-col gap-3 rounded-card transition-transform duration-150 ease-out-strong focus-within:ring-2 focus-within:ring-mtogo-focus-ring focus-within:ring-offset-4 focus-within:ring-offset-mtogo-surface-page motion-reduce:transition-none motion-safe:[&:has(a:active)]:scale-[0.99]">
        <div className="relative overflow-hidden rounded-card bg-mtogo-surface-selected">
          {/* A Restaurant that cannot take Orders is dimmed; the label on the
              photo says why, so the state never rests on the dimming alone. */}
          <div
            className={clx(
              "motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out-strong motion-safe:[@media(hover:hover)]:group-hover:scale-[1.03]",
              !orderable && "opacity-60 grayscale",
            )}
          >
            <PhotoWithPlaceholder
              kind="card"
              photo={restaurant.cover}
              name={restaurant.name}
              missingText={text.no_cover}
              priority={priority}
            />
          </div>
          {status && (
            <span
              className="absolute left-3 top-3 inline-flex rounded-full bg-mtogo-status-warning-surface px-3 py-1 text-base font-medium leading-6 text-mtogo-status-warning-text shadow-sm"
              data-testid="restaurant-card-status"
            >
              {status.label}
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-0.5 px-0.5">
          <h3 className="min-w-0 text-balance text-lg font-semibold leading-6 text-mtogo-text-primary">
            <MenuLink
              href={`/restaurants/${encodeURIComponent(restaurant.id)}${menuSearch}`}
              className="after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
            >
              {restaurant.name}
            </MenuLink>
          </h3>
          {/* The same rating rules as the menu (#284), average only. */}
          <FactsLine
            items={[
              {
                key: "rating",
                content: (
                  <FoodRatingFact
                    rating={restaurant.food_rating}
                    locale={locale}
                    showCount={false}
                  />
                ),
              },
              ...cuisines
                .slice(0, 2)
                .map((name) => ({ key: name, content: name })),
              { key: "area", content: restaurant.address_city },
            ]}
          />
          {coverage && (
            <p
              className="text-base leading-6 text-mtogo-text-primary"
              data-testid="restaurant-card-coverage"
            >
              {coverage}
            </p>
          )}
          {status && (
            <p
              className="text-base leading-6 text-mtogo-text-secondary"
              data-testid="restaurant-card-status-note"
            >
              {status.note}
            </p>
          )}
        </div>
      </article>
    </li>
  )
}
