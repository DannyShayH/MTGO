import {
  CUISINE_NAMES,
  CUSTOMER_MENU_TEXT,
  CUSTOMER_OPENING_HOURS_TEXT,
  RESTAURANT_FACTS_TEXT,
  nextOpeningText,
  openingHoursWeek,
  orderCuisines,
  todaysHoursText,
  type CustomerOpeningPeriod,
  type Locale,
} from "@dtc/i18n"
import { ChevronRightMini } from "@medusajs/icons"
import type { RestaurantMenu } from "@lib/data/restaurant-menu"
import { FactsLine } from "@modules/common/components/facts-line"
import { FoodRatingFact } from "@modules/common/components/food-rating-fact"
import { PhotoWithPlaceholder } from "@modules/common/components/photo-with-placeholder"
import type { BasketLine } from "@modules/menu/components/add-dish-button"
import HistoryBackLink from "@modules/menu/components/back-link"
import BasketBar from "@modules/menu/components/basket-bar"
import CategoryNav from "@modules/menu/components/category-nav"
import Dish from "@modules/menu/components/dish"

const page =
  "content-container flex min-h-[60vh] max-w-3xl flex-col gap-4 py-3 xsmall:gap-6 xsmall:py-8 small:py-12"

/** Back to the homepage, keeping the selected location. */
function BackLink({ href, locale }: { href: string; locale: Locale }) {
  return (
    <HistoryBackLink
      href={href}
      className="inline-flex min-h-11 w-fit items-center rounded-md text-base font-medium text-mtogo-text-link underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtogo-focus-ring"
    >
      {CUSTOMER_MENU_TEXT[locale].back_to_restaurants}
    </HistoryBackLink>
  )
}

function StatusBadge({
  restaurant,
  locale,
}: {
  restaurant: RestaurantMenu["restaurant"]
  locale: Locale
}) {
  const text = CUSTOMER_MENU_TEXT[locale]
  const tone = restaurant.receiving_new_orders
    ? "bg-mtogo-status-success-surface text-mtogo-status-success-text"
    : "bg-mtogo-status-warning-surface text-mtogo-status-warning-text"
  let label = text.open
  if (!restaurant.is_open) label = text.closed
  else if (!restaurant.receiving_new_orders) label = text.not_receiving
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-base font-medium ${tone}`}
      data-testid="restaurant-status"
    >
      {label}
    </span>
  )
}

/**
 * Today's opening hours, and the whole week behind "See opening hours"
 * (#274). A native disclosure: keyboard and screen readers get it for free,
 * and the header stays one line until the Customer asks for the week.
 */
function OpeningHours({
  periods,
  locale,
  now,
}: {
  periods: CustomerOpeningPeriod[]
  locale: Locale
  now: Date
}) {
  const text = CUSTOMER_OPENING_HOURS_TEXT[locale]
  return (
    <div
      className="flex min-w-0 flex-col gap-1"
      data-testid="restaurant-opening-hours"
    >
      <p
        className="text-base leading-6 text-mtogo-text-primary"
        data-testid="restaurant-opening-hours-today"
      >
        {todaysHoursText(locale, periods, now)}
      </p>
      <details className="group text-base">
        <summary className="inline-flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-md py-2 pr-1 font-medium text-mtogo-text-link underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtogo-focus-ring [&::-webkit-details-marker]:hidden">
          <ChevronRightMini
            aria-hidden="true"
            className="shrink-0 transition-transform duration-150 ease-out group-open:rotate-90 motion-reduce:transition-none"
          />
          {text.see_week}
        </summary>
        <dl
          className="mt-1 grid max-w-sm grid-cols-[auto_1fr] gap-x-6 gap-y-1 rounded-card border border-mtogo-border-subtle bg-mtogo-surface-card px-4 py-3 leading-6"
          aria-label={text.week_title}
          data-testid="restaurant-opening-hours-week"
        >
          {openingHoursWeek(locale, periods, now).map(
            ({ day, hours, isToday }) => (
              <div
                key={day}
                className={`col-span-2 grid grid-cols-subgrid ${
                  isToday
                    ? "font-semibold text-mtogo-text-primary"
                    : "text-mtogo-text-secondary"
                }`}
              >
                <dt>{day}</dt>
                <dd className="tabular-nums">{hours}</dd>
              </div>
            ),
          )}
        </dl>
      </details>
    </div>
  )
}

/**
 * What kind of place this is, under the name (#284): one quiet line of facts
 * (the food rating, cuisines and area, separated by middle dots, wrapping on
 * a narrow phone) and the Restaurant's own description. Text only, no card
 * and no motion: it is simply there when the page renders.
 */
function RestaurantFacts({
  restaurant,
  locale,
}: {
  restaurant: RestaurantMenu["restaurant"]
  locale: Locale
}) {
  const facts = [
    {
      key: "rating",
      content: (
        <FoodRatingFact rating={restaurant.food_rating} locale={locale} />
      ),
    },
    ...orderCuisines(restaurant.cuisines)
      .slice(0, 2)
      .map((code) => ({ key: code, content: CUISINE_NAMES[locale][code] })),
    { key: "area", content: restaurant.address_city },
  ]
  const description = restaurant.description?.[locale]
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <FactsLine
        items={facts}
        role="group"
        aria-label={RESTAURANT_FACTS_TEXT[locale].facts}
        data-testid="restaurant-facts"
      />
      {description && (
        <p
          className="max-w-[60ch] text-pretty text-base leading-6 text-mtogo-text-primary [overflow-wrap:anywhere]"
          data-testid="restaurant-description"
        >
          {description}
        </p>
      )}
    </div>
  )
}

/** The Customer's view of one active Restaurant's menu, open or closed. */
export default function MenuTemplate({
  menu,
  locale,
  countryCode,
  basket,
  basketSummary,
  backHref,
}: {
  menu: RestaurantMenu
  locale: Locale
  countryCode: string
  /** The Customer's basket lines by dish variant. */
  basket: Record<string, BasketLine>
  /** Item count and total for the phone basket bar. */
  basketSummary?: { count: number; total: number }
  backHref?: string
}) {
  const text = CUSTOMER_MENU_TEXT[locale]
  const { restaurant, categories } = menu
  const now = new Date()
  return (
    <div className="bg-mtogo-surface-page" lang={locale}>
      <div className={page} data-testid="restaurant-menu">
        {backHref && <BackLink href={backHref} locale={locale} />}
        {/* The cover leads the page, full width, with the name on it (#278).
            A Restaurant without a cover gets the same header in text. */}
        {restaurant.cover ? (
          <div
            className="relative -mx-6 aspect-[2/1] overflow-hidden bg-mtogo-surface-selected xsmall:mx-0 xsmall:aspect-[21/9] xsmall:rounded-card"
            data-testid="restaurant-menu-cover"
          >
            <PhotoWithPlaceholder
              kind="banner"
              photo={restaurant.cover}
              name={restaurant.name}
              missingText={text.no_photo}
              priority
            />
            {/* A dark fade under the name keeps it legible on any photo. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-mtogo-text-primary/80 via-mtogo-text-primary/20 to-transparent"
            />
            <h1 className="absolute inset-x-0 bottom-0 text-balance px-6 pb-4 text-2xl font-semibold leading-tight tracking-heading text-mtogo-text-on-primary xsmall:pb-5 xsmall:text-3xl">
              {restaurant.name}
            </h1>
          </div>
        ) : (
          <h1 className="text-balance text-2xl font-semibold leading-tight tracking-heading text-mtogo-text-primary xsmall:text-3xl">
            {restaurant.name}
          </h1>
        )}
        <header className="flex min-w-0 flex-col gap-2 xsmall:gap-3">
          <RestaurantFacts restaurant={restaurant} locale={locale} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <StatusBadge restaurant={restaurant} locale={locale} />
            <p className="text-base leading-6 text-mtogo-text-secondary">
              {text.price_note}
            </p>
          </div>
          {restaurant.opening_hours && (
            <OpeningHours
              periods={restaurant.opening_hours}
              locale={locale}
              now={now}
            />
          )}
          {!restaurant.receiving_new_orders && (
            <p
              className="max-w-[60ch] rounded-card bg-mtogo-status-warning-surface px-4 py-3 text-base leading-6 text-mtogo-status-warning-text"
              role="status"
              data-testid="restaurant-not-receiving"
            >
              {restaurant.is_open ? text.not_receiving_note : text.closed_note}
              {!restaurant.is_open && restaurant.next_opening_at && (
                <>
                  {" "}
                  {nextOpeningText(locale, restaurant.next_opening_at, now)}.
                </>
              )}
            </p>
          )}
        </header>

        {categories.length === 0 && (
          <div className="rounded-card border border-mtogo-border-subtle bg-mtogo-surface-card px-4 py-6">
            <h2 className="text-lg font-medium text-mtogo-text-primary">
              {text.empty_title}
            </h2>
            <p className="mt-1 text-base leading-6 text-mtogo-text-secondary">
              {text.empty_note}
            </p>
          </div>
        )}

        {categories.length > 1 && (
          <CategoryNav
            label={text.categories}
            categories={categories.map(({ id, name }) => ({
              id,
              name: name[locale],
            }))}
          />
        )}

        {categories.map((category) => (
          <section
            key={category.id}
            id={category.id}
            aria-labelledby={`${category.id}-title`}
            // Below the sticky header and category row.
            className="scroll-mt-32"
            data-testid="menu-category"
          >
            <h2
              id={`${category.id}-title`}
              tabIndex={-1}
              className="text-xl font-semibold leading-7 text-mtogo-text-primary focus:outline-none"
            >
              {category.name[locale]}
            </h2>
            <ul className="mt-2 rounded-card border border-mtogo-border-subtle bg-mtogo-surface-card px-4">
              {category.dishes.map((dish) => (
                <Dish
                  key={dish.id}
                  dish={dish}
                  restaurantId={restaurant.id}
                  locale={locale}
                  countryCode={countryCode}
                  canOrder={restaurant.receiving_new_orders}
                  basketLine={basket[dish.variant_id] ?? null}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {basketSummary && <BasketBar initial={basketSummary} locale={locale} />}
    </div>
  )
}

/** The Restaurant is unknown or not on MTOGO, or the menu could not be loaded. */
export function MenuNotice({
  kind,
  locale,
  retryHref,
  backHref,
}: {
  kind: "not_found" | "unavailable"
  locale: Locale
  retryHref?: string
  backHref?: string
}) {
  const text = CUSTOMER_MENU_TEXT[locale]
  const isError = kind === "unavailable"
  return (
    <div className="bg-mtogo-surface-page" lang={locale}>
      <div className={page} data-testid={`restaurant-menu-${kind}`}>
        {backHref && <BackLink href={backHref} locale={locale} />}
        <div
          className={`rounded-card px-4 py-6 ${
            isError
              ? "bg-mtogo-status-error-surface text-mtogo-status-error-text"
              : "border border-mtogo-border-subtle bg-mtogo-surface-card text-mtogo-text-primary"
          }`}
          role={isError ? "alert" : undefined}
        >
          <h1 className="text-xl font-semibold leading-7">
            {text[`${kind}_title`]}
          </h1>
          <p className="mt-1 text-base leading-6">{text[`${kind}_note`]}</p>
          {isError && retryHref && (
            <a
              href={retryHref}
              className="mt-4 inline-flex min-h-11 items-center rounded-md bg-mtogo-action-primary px-4 text-base font-medium text-mtogo-text-on-primary hover:bg-mtogo-action-primary-hover active:bg-mtogo-action-primary-pressed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtogo-focus-ring"
            >
              {text.retry}
            </a>
          )}
        </div>
      </div>
    </div>
  )
}
