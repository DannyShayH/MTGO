import {
  listRestaurantDishPhotoAttachments,
  readDishPhotos,
} from "../../photos/read-dish-photos"
import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  QueryContext,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { evaluateNewOrderEligibility } from "../../restaurants/eligibility"
import { restaurantNotFound } from "../../restaurants/steps/restaurant-exists"
import { RESTAURANT_MODULE } from "../../../modules/restaurant"
import type RestaurantModuleService from "../../../modules/restaurant/service"
import { startMenuReadTiming } from "../../../observability/menu-read-timing"
import { publicPhotoUrls } from "../../photos/public-photo"
import { loadFoodInformationTranslator } from "../food-information"
import { readPublicFoodRatings } from "../../feedback/public-food-rating"
import { publicDescription } from "../../restaurants/description"
import {
  customerOpeningHours,
  isOpeningHoursReleased,
} from "../../opening-hours/present-hours"
import type { OpeningHoursPeriod } from "../../../modules/restaurant/opening-hours"
import {
  MENU_CURRENCY,
  MenuCategoryRecord,
  MenuProductRecord,
  PublishedCategory,
  publishedMenuOf,
} from "../published-menu"

type RestaurantMenuRecord = {
  id: string
  name: string
  address_city: string
  cuisines?: string[] | null
  description_da: string | null
  description_en: string | null
  is_active: boolean
  is_open: boolean
  delivery_area_postal_codes?: { postal_code: string }[]
  opening_hours_periods?: OpeningHoursPeriod[]
  menu_categories?: MenuCategoryRecord[]
}

/**
 * The Query entity of the Restaurant-product link (`src/links/restaurant-product.ts`).
 * The link's own `entryPoint` is set only once the application has loaded its
 * links, so the name is stated here.
 */
export const RESTAURANT_PRODUCT_LINK = "restaurant_product"

/** A product as Query returns it, before its dish's category becomes `menu_category`. */
type MenuDishProductRecord = MenuProductRecord & {
  menu_dish?: { category_id: string } | null
}

/** The Restaurant with its categories; nothing when it does not exist. */
async function readRestaurantRecord(
  container: MedusaContainer,
  restaurant_id: string,
  isOpeningHoursShown = false,
): Promise<RestaurantMenuRecord | null> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "restaurant",
    fields: [
      "id",
      "name",
      "address_city",
      "cuisines",
      "description_da",
      "description_en",
      "is_active",
      "is_open",
      "delivery_area_postal_codes.postal_code",
      ...(isOpeningHoursShown
        ? [
            "opening_hours_periods.weekday",
            "opening_hours_periods.opens_at",
            "opening_hours_periods.closes_at",
          ]
        : []),
      "menu_categories.*",
    ],
    filters: { id: restaurant_id },
  })
  // The links' generated query types exist only after a build, so the shape is stated here.
  const [restaurant] = data as unknown as RestaurantMenuRecord[]
  return restaurant ?? null
}

const CALCULATED_PRICE_FIELDS = [
  "calculated_price.calculated_amount",
  "calculated_price.currency_code",
  "calculated_price.is_calculated_price_tax_inclusive",
]
const calculatedPriceContext = () => ({
  calculated_price: QueryContext({ currency_code: MENU_CURRENCY }),
})

/**
 * Every dish linked to the Restaurant, published or not, with its content and,
 * unless `withPrices` is false, Medusa's calculated DKK price. It is read
 * through the Restaurant's product link, so it needs only the Restaurant id
 * and runs alongside the Restaurant read instead of after it (#206).
 *
 * The calculated price runs Medusa's pricing for every variant, the slowest
 * part of the read on staging. The basket check and publication need it, as
 * the proof that a cart can charge the dish; the Customer menu shows the
 * dish's own published price and skips it.
 */
async function readMenuProducts(
  container: MedusaContainer,
  restaurant_id: string,
  {
    withPrices = true,
    productIds,
  }: { withPrices?: boolean; productIds?: string[] } = {},
): Promise<MenuProductRecord[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: links } = await query.graph({
    entity: RESTAURANT_PRODUCT_LINK,
    fields: [
      "product.id",
      "product.status",
      "product.menu_dish.*",
      "product.variants.id",
      ...(withPrices
        ? CALCULATED_PRICE_FIELDS.map((field) => `product.variants.${field}`)
        : []),
    ],
    filters: productIds
      ? { restaurant_id, product_id: productIds }
      : { restaurant_id },
    ...(withPrices
      ? { context: { product: { variants: calculatedPriceContext() } } }
      : {}),
  })
  return (
    links as unknown as { product?: MenuDishProductRecord | null }[]
  ).flatMap(({ product }) =>
    product
      ? [
          {
            ...product,
            menu_category: product.menu_dish
              ? { id: product.menu_dish.category_id }
              : null,
          },
        ]
      : [],
  )
}

/**
 * The Restaurant with its valid published menu, read fresh; nothing when the
 * Restaurant does not exist. The Restaurant and its dish prices are read at
 * the same time. The price is Medusa's calculated DKK price, the amount a
 * cart would charge, in display units.
 *
 * With `productIds`, the menu holds only those of its dishes, read and
 * priced alone: each dish is judged on its own, so they are the same dishes
 * the whole menu would hold (#326).
 */
export async function readRestaurantWithMenu(
  container: MedusaContainer,
  restaurant_id: string,
  { productIds }: { productIds?: string[] } = {},
): Promise<{
  restaurant: RestaurantMenuRecord
  menu: PublishedCategory[]
} | null> {
  const [restaurant, products] = await Promise.all([
    readRestaurantRecord(container, restaurant_id),
    readMenuProducts(container, restaurant_id, { productIds }),
  ])
  if (!restaurant) return null
  return {
    restaurant,
    menu: publishedMenuOf(restaurant.menu_categories ?? [], products),
  }
}

/**
 * The Customer menu's dishes: their published prices, without Medusa's
 * pricing. A published dish without a published price (one published before
 * prices were recorded on the dish) still gets its calculated price, read for
 * those dishes alone, so no dish disappears from the menu.
 */
async function readCustomerMenuProducts(
  container: MedusaContainer,
  restaurant_id: string,
): Promise<MenuProductRecord[]> {
  const products = await readMenuProducts(container, restaurant_id, {
    withPrices: false,
  })
  const unpriced = products
    .filter(
      ({ status, menu_dish }) =>
        status === "published" &&
        menu_dish &&
        menu_dish.published_price == null,
    )
    .map(({ id }) => id)
  if (!unpriced.length) return products
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "product",
      fields: [
        "id",
        "variants.id",
        ...CALCULATED_PRICE_FIELDS.map((field) => `variants.${field}`),
      ],
      filters: { id: unpriced },
      context: { variants: calculatedPriceContext() },
    })
  const priced = new Map(
    (data as unknown as Pick<MenuProductRecord, "id" | "variants">[]).map(
      (product) => [product.id, product.variants],
    ),
  )
  return products.map((product) =>
    priced.has(product.id)
      ? { ...product, variants: priced.get(product.id) }
      : product,
  )
}

/** Adds current owned photos only to views that expose images. */
export async function withDishPhotos(
  container: MedusaContainer,
  restaurant_id: string,
  menu: PublishedCategory[],
  includeMissing = true,
) {
  const photos = await readDishPhotos(
    container,
    restaurant_id,
    menu.flatMap(({ dishes }) => dishes.map(({ id }) => id)),
  )
  return menu.map((category) => ({
    ...category,
    dishes: category.dishes.map((dish) => {
      const photo = photos.get(dish.id) ?? null
      return photo || includeMissing ? { ...dish, photo } : dish
    }),
  }))
}

/** The valid published menu that activation readiness counts and Customers see. */
export async function readPublishedMenu(
  container: MedusaContainer,
  restaurant_id: string,
): Promise<PublishedCategory[]> {
  return (await readRestaurantWithMenu(container, restaurant_id))?.menu ?? []
}

/** The cover's stable public URLs (#278), or null without a cover. */
async function readCover(container: MedusaContainer, restaurant_id: string) {
  const [cover] = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listPhotoAttachments({ restaurant_id, kind: "cover" })
  return cover ? publicPhotoUrls(cover) : null
}

/**
 * The public menu of an active Restaurant, open or closed. An inactive
 * Restaurant answers exactly like one that does not exist.
 *
 * The Restaurant, the dish prices, the dish photo records, the cover and the
 * public food rating (#284, one aggregate query) are read at the same time,
 * so the read takes as long as the slowest of them, not their sum (#206).
 * Only the published dishes' photos get URLs. Each part is timed on the
 * private exporter, and a read over one second logs its breakdown (#202).
 */
export async function readCustomerMenu(
  container: MedusaContainer,
  restaurant_id: string,
) {
  const timing = startMenuReadTiming()
  // The hours come with the Restaurant record, only once released (#274).
  const isOpeningHoursShown = isOpeningHoursReleased(container)
  const [restaurant, products, [attachments, cover], foodRatings] =
    await Promise.all([
      timing.time("restaurant", () =>
        readRestaurantRecord(container, restaurant_id, isOpeningHoursShown),
      ),
      timing.time("dish_prices", () =>
        readCustomerMenuProducts(container, restaurant_id),
      ),
      // Listed for the whole Restaurant: which dishes are published is known only later.
      timing.time("photos", () =>
        Promise.all([
          listRestaurantDishPhotoAttachments(container, restaurant_id),
          readCover(container, restaurant_id),
        ]),
      ),
      timing.time("food_rating", () =>
        readPublicFoodRatings(container, [restaurant_id]),
      ),
    ])
  if (!restaurant?.is_active) throw restaurantNotFound()
  const menu = publishedMenuOf(restaurant.menu_categories ?? [], products, {
    pricedBy: "published",
  })
  const dishes = menu.flatMap((category) => category.dishes)
  const published = new Set(dishes.map(({ id }) => id))
  const photos = await timing.time(
    "photo_urls",
    async () =>
      new Map(
        attachments
          .filter(({ resource_id }) => published.has(resource_id))
          .map((photo) => [photo.resource_id, publicPhotoUrls(photo)]),
      ),
  )
  const translateFoodInformation = await timing.time("food_information", () =>
    loadFoodInformationTranslator(container, dishes),
  )
  timing.finish(container.resolve(ContainerRegistrationKeys.LOGGER), {
    dishes: dishes.length,
    photos: dishes.filter(({ id }) => photos.get(id)).length,
  })
  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      address_city: restaurant.address_city,
      cuisines: restaurant.cuisines ?? [],
      description: publicDescription(
        restaurant.description_da,
        restaurant.description_en,
      ),
      food_rating: foodRatings.get(restaurant.id) ?? null,
      cover,
      is_open: restaurant.is_open,
      ...evaluateNewOrderEligibility({
        is_active: restaurant.is_active,
        is_open: restaurant.is_open,
        delivery_postal_codes: (
          restaurant.delivery_area_postal_codes ?? []
        ).map(({ postal_code }) => postal_code),
      }),
      ...(isOpeningHoursShown
        ? customerOpeningHours(restaurant, new Date())
        : {}),
    },
    categories: menu.map((category) => ({
      ...category,
      dishes: category.dishes.map(({ allergens, food_labels, ...dish }) => ({
        ...dish,
        photo: photos.get(dish.id) ?? null,
        food_information: translateFoodInformation({ allergens, food_labels }),
      })),
    })),
  }
}

export const readRestaurantMenuStep = createStep(
  "read-restaurant-menu",
  async (input: { restaurant_id: string }, { container }) =>
    new StepResponse(await readCustomerMenu(container, input.restaurant_id)),
)
