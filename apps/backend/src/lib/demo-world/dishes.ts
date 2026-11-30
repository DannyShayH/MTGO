import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { readRestaurantWithMenu } from "../../workflows/menu/steps/read-menu"
import { attachFirstPhotoWorkflow } from "../../workflows/photos"
import { findDemoPhotoDirectory } from "./covers"
import { DEMO_WORLD_RESTAURANTS, type DemoWorldRestaurant } from "./restaurants"

/**
 * A photo for every dish and drink of the three prime Restaurants (#278),
 * keyed by the demo world plan: `scarpetta/margherita` is Scarpetta's
 * `margherita` in `restaurants.ts`. The files in `dishes/<restaurant>/` are
 * 800×600 WebP; `dishes/CREDITS.md` names each photographer and licence.
 */
export type DemoDishPhoto = {
  /** The plan's Restaurant key. */
  restaurant: string
  /** The plan's dish key within that Restaurant. */
  dish: string
  photographer: string
  licence: "Unsplash License" | "Pexels License"
  source: string
}

// prettier-ignore
export const DEMO_DISH_PHOTOS: DemoDishPhoto[] = [
  { restaurant: "scarpetta", dish: "carpaccio", photographer: "Dmitriy Frantsev", licence: "Unsplash License", source: "https://unsplash.com/photos/green-leaves-covered-meat-slices-on-white-plate-4LDTmCWmIKo" },
  { restaurant: "scarpetta", dish: "burrata", photographer: "Sebastian Coman Photography", licence: "Unsplash License", source: "https://unsplash.com/photos/sliced-fruit-on-white-ceramic-plate-UE7YA2igrxQ" },
  { restaurant: "scarpetta", dish: "arancini", photographer: "Zoshua Colah", licence: "Unsplash License", source: "https://unsplash.com/photos/crispy-arancini-with-tomato-sauce-are-delightful-tCIFd8dkUAs" },
  { restaurant: "scarpetta", dish: "focaccia", photographer: "Diego Arenas de Rodrigo", licence: "Unsplash License", source: "https://unsplash.com/photos/focaccia-bread-with-rosemary-on-a-wooden-board-NZ8UM4NCkbQ" },
  { restaurant: "scarpetta", dish: "pizza-patate", photographer: "Josephine Amalie Paysen", licence: "Unsplash License", source: "https://unsplash.com/photos/a-pizza-sitting-on-top-of-a-wooden-cutting-board-zww7gL8O6k8" },
  { restaurant: "scarpetta", dish: "margherita", photographer: "Aurélien Lemasson-Théobald", licence: "Unsplash License", source: "https://unsplash.com/photos/round-cooked-pizza-x00CzBt4Dfk" },
  { restaurant: "scarpetta", dish: "diavola", photographer: "tommao wang", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-pizza-on-a-plate-on-a-table-brC9jqsAxmU" },
  { restaurant: "scarpetta", dish: "salsiccia", photographer: "Mirko Fabian", licence: "Unsplash License", source: "https://unsplash.com/photos/a-pizza-with-broccoli-and-cheese-je47rnIvz20" },
  { restaurant: "scarpetta", dish: "prosciutto", photographer: "David Nuescheler", licence: "Unsplash License", source: "https://unsplash.com/photos/pepperoni-pizza-with-green-leafed-toppings-gUBJ9vSlky0" },
  { restaurant: "scarpetta", dish: "cacio-e-pepe", photographer: "Chris Weiher", licence: "Unsplash License", source: "https://unsplash.com/photos/spaghetti-carbonara-served-in-a-metal-pan-with-cheese-8sdRfiPf4Qo" },
  { restaurant: "scarpetta", dish: "ragu", photographer: "sorin popa", licence: "Unsplash License", source: "https://unsplash.com/photos/pasta-with-green-leaf-on-black-plate-XAxvKp0tdwU" },
  { restaurant: "scarpetta", dish: "vongole", photographer: "Ensora", licence: "Unsplash License", source: "https://unsplash.com/photos/pasta-dish-on-white-ceramic-plate-2Hbj43Nn2BM" },
  { restaurant: "scarpetta", dish: "gnocchi", photographer: "Nathalie Klippert", licence: "Unsplash License", source: "https://unsplash.com/photos/a-white-plate-topped-with-food-on-top-of-a-wooden-table-c8anfbnfPRo" },
  { restaurant: "scarpetta", dish: "tiramisu", photographer: "Olga Petnyunene", licence: "Unsplash License", source: "https://unsplash.com/photos/a-piece-of-cake-on-a-plate-with-a-spoon-n3GkbNzur3s" },
  { restaurant: "scarpetta", dish: "panna-cotta", photographer: "Karly Gomez", licence: "Unsplash License", source: "https://unsplash.com/photos/sliced-strawberries-in-clear-glass-jar-with-cream-lK1Q5RyD6tc" },
  { restaurant: "scarpetta", dish: "cannoli", photographer: "Claudio Pantoni", licence: "Unsplash License", source: "https://unsplash.com/photos/brown-bread-with-white-icing-on-white-ceramic-plate-RXIvf9wR60U" },
  { restaurant: "scarpetta", dish: "affogato", photographer: "kimia kazemi", licence: "Unsplash License", source: "https://unsplash.com/photos/a-cup-of-coffee-with-a-spoon-JdfNXZAuk98" },
  { restaurant: "scarpetta", dish: "pizza-cavolfiore", photographer: "Raamin ka", licence: "Unsplash License", source: "https://unsplash.com/photos/a-delicious-pizza-is-ready-to-be-enjoyed-gcrS3bUx1aI" },
  { restaurant: "scarpetta", dish: "vitello-tonnato", photographer: "Cook Eat", licence: "Pexels License", source: "https://www.pexels.com/photo/vitello-tonnato-on-white-ceramic-plate-6671870/" },
  { restaurant: "scarpetta", dish: "kantareller", photographer: "engin akyurt", licence: "Unsplash License", source: "https://unsplash.com/photos/pasta-dish-on-white-ceramic-plate-o7KD3rwAcVI" },
  { restaurant: "scarpetta", dish: "amatriciana", photographer: "Max Griss", licence: "Pexels License", source: "https://www.pexels.com/photo/delicious-rigatoni-pasta-with-parmesan-cheese-37180268/" },
  { restaurant: "scarpetta", dish: "limonade", photographer: "Laura Chouette", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-with-lemon-juice-TecD-1MTMiE" },
  { restaurant: "scarpetta", dish: "pellegrino", photographer: "KOBU Agency", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-on-gray-surface-TWIRIAizZFU" },
  { restaurant: "scarpetta", dish: "aranciata", photographer: "Jarritos Mexican Soda", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-glass-pitcher-and-clear-glass-pitcher-Ks9ZlVB_MOw" },
  { restaurant: "scarpetta", dish: "cola", photographer: "Qasim Malick", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-with-ice-and-black-liquid-i597Mg_WSPw" },
  { restaurant: "scarpetta", dish: "peroni", photographer: "Tetiana Padurets", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-glass-of-beer-3HiuMK2tH7Y" },
  { restaurant: "scarpetta", dish: "chianti", photographer: "Duminda Perera", licence: "Unsplash License", source: "https://unsplash.com/photos/a-bottle-of-wine-sitting-on-top-of-a-table-KKv5cgmhyRg" },
  { restaurant: "scarpetta", dish: "prosecco", photographer: "Fran Taylor", licence: "Unsplash License", source: "https://unsplash.com/photos/a-bottle-of-wine-and-a-glass-on-a-table-O6xnE4kW4_I" },
  { restaurant: "scarpetta", dish: "montepulciano", photographer: "Egor Myznik", licence: "Unsplash License", source: "https://unsplash.com/photos/a-bottle-of-wine-sitting-on-top-of-a-table-uziaKhatWDU" },
  { restaurant: "mezze-vesterbro", dish: "hummus", photographer: "Imad 786", licence: "Unsplash License", source: "https://unsplash.com/photos/a-plate-of-hummus-pita-bread-and-a-bowl-of-olive-oil-n5I4Ix008-0" },
  { restaurant: "mezze-vesterbro", dish: "baba-ghanoush", photographer: "Vicky Ng", licence: "Unsplash License", source: "https://unsplash.com/photos/green-soup-on-brown-wooden-bowl-SnsV0T5dWOk" },
  { restaurant: "mezze-vesterbro", dish: "tabbouleh", photographer: "Hamza Zaidi", licence: "Unsplash License", source: "https://unsplash.com/photos/sliced-lemon-on-white-ceramic-bowl-beside-stainless-steel-fork-pyJ_eHgRikw" },
  { restaurant: "mezze-vesterbro", dish: "labneh", photographer: "Rimsha Noor", licence: "Unsplash License", source: "https://unsplash.com/photos/a-bowl-of-food-with-a-spoon-next-to-it-rKOYviXCUUg" },
  { restaurant: "mezze-vesterbro", dish: "falafel", photographer: "Chez Le Libanais", licence: "Unsplash License", source: "https://unsplash.com/photos/falafel-bowl-with-pickles-and-spices-9oepWGu1bSQ" },
  { restaurant: "mezze-vesterbro", dish: "halloumi", photographer: "Marshalok Brend", licence: "Unsplash License", source: "https://unsplash.com/photos/grilled-halloumi-cheese-with-cherry-tomatoes-ZpalICSj9WY" },
  { restaurant: "mezze-vesterbro", dish: "kibbeh", photographer: "Semi O", licence: "Unsplash License", source: "https://unsplash.com/photos/cooked-food-WNacS0CXFhk" },
  { restaurant: "mezze-vesterbro", dish: "batata-harra", photographer: "Markus Winkler", licence: "Unsplash License", source: "https://unsplash.com/photos/a-white-plate-topped-with-potatoes-and-greens-eZjk5BLDiA0" },
  { restaurant: "mezze-vesterbro", dish: "fatayer", photographer: "Anastase Maragos", licence: "Unsplash License", source: "https://unsplash.com/photos/spanakopita-and-orange-drink-on-patterned-table-PUxLFXcUVSg" },
  { restaurant: "mezze-vesterbro", dish: "shish-taouk", photographer: "Hamid Roshaan", licence: "Unsplash License", source: "https://unsplash.com/photos/grilled-meat-on-charcoal-grill-uIiMSu88RZQ" },
  { restaurant: "mezze-vesterbro", dish: "kafta", photographer: "Suad Kamardeen", licence: "Unsplash License", source: "https://unsplash.com/photos/roasted-meat-dish-3lnsCAQm23U" },
  { restaurant: "mezze-vesterbro", dish: "mixed-grill", photographer: "Alfredo Burgos", licence: "Unsplash License", source: "https://unsplash.com/photos/a-wooden-cutting-board-topped-with-lots-of-food-4NyPRYrNPJo" },
  { restaurant: "mezze-vesterbro", dish: "chicken-shawarma", photographer: "mahsa shamshiri fard", licence: "Unsplash License", source: "https://unsplash.com/photos/a-plate-of-food-with-a-variety-of-different-foods-on-it-Iax8VBp6CdU" },
  { restaurant: "mezze-vesterbro", dish: "falafel-plate", photographer: "Zoshua Colah", licence: "Unsplash License", source: "https://unsplash.com/photos/a-white-plate-topped-with-meatballs-and-a-salad-WVoLfiKbYBQ" },
  { restaurant: "mezze-vesterbro", dish: "shawarma-wrap", photographer: "Alexander Mils", licence: "Unsplash License", source: "https://unsplash.com/photos/beef-shawarma-SNLfVYmL8os" },
  { restaurant: "mezze-vesterbro", dish: "falafel-wrap", photographer: "Brayden Prato", licence: "Unsplash License", source: "https://unsplash.com/photos/a-plate-with-a-sandwich-and-fries-on-it-IRv8V9Hb8gI" },
  { restaurant: "mezze-vesterbro", dish: "halloumi-wrap", photographer: "Emma Miller", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-sandwich-with-tomatoes-and-lettuce-QJ2YWCcaVRQ" },
  { restaurant: "mezze-vesterbro", dish: "baklava", photographer: "Encal Media", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-tray-of-food-lzmJLQj75Dc" },
  { restaurant: "mezze-vesterbro", dish: "knafeh", photographer: "Shoeib Abolhassani", licence: "Unsplash License", source: "https://unsplash.com/photos/a-small-pastry-with-pistachios-on-top-WEPYQ0MwzAk" },
  { restaurant: "mezze-vesterbro", dish: "muhammara", photographer: "Ayşe İpek", licence: "Pexels License", source: "https://www.pexels.com/photo/traditional-turkish-muhammara-with-walnuts-30737874/" },
  { restaurant: "mezze-vesterbro", dish: "ayran", photographer: "Cihan Çimen", licence: "Pexels License", source: "https://www.pexels.com/photo/traditional-turkish-lahmacun-with-salad-and-ayran-32562202/" },
  { restaurant: "mezze-vesterbro", dish: "mint-lemonade", photographer: "Iamninoslav", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-with-yellow-liquid-and-green-leaf-NgN7e6ROip0" },
  { restaurant: "mezze-vesterbro", dish: "cola", photographer: "Qasim Malick", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-with-ice-and-black-liquid-i597Mg_WSPw" },
  { restaurant: "mezze-vesterbro", dish: "water", photographer: "KOBU Agency", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-on-gray-surface-TWIRIAizZFU" },
  { restaurant: "mezze-vesterbro", dish: "almaza", photographer: "Timothy Dykes", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-glass-of-beer-with-drops-of-water-Lq1rOaigDoY" },
  { restaurant: "bistro-classen", dish: "steak-frites", photographer: "meat Adil", licence: "Unsplash License", source: "https://unsplash.com/photos/a-perfectly-cooked-steak-with-fries-and-salad-d5EjL94rhZ0" },
  { restaurant: "bistro-classen", dish: "moules-frites", photographer: "Nikolay Smeh", licence: "Unsplash License", source: "https://unsplash.com/photos/black-fish-on-black-round-container-godkmdG6M6o" },
  { restaurant: "bistro-classen", dish: "kylling", photographer: "Cisco Lin", licence: "Unsplash License", source: "https://unsplash.com/photos/grilled-meat-on-black-round-plate-YMkX5NjURhk" },
  { restaurant: "bistro-classen", dish: "risotto", photographer: "Max Griss", licence: "Unsplash License", source: "https://unsplash.com/photos/cooked-rice-with-green-vegetable-on-white-round-plate-D9fAmtjC284" },
  { restaurant: "bistro-classen", dish: "pommes", photographer: "Mitchell Luo", licence: "Unsplash License", source: "https://unsplash.com/photos/a-basket-of-french-fries-sitting-on-top-of-a-wooden-table-ChXHveqrb28" },
  { restaurant: "bistro-classen", dish: "salat", photographer: "Karori Production", licence: "Unsplash License", source: "https://unsplash.com/photos/a-bowl-of-fresh-vibrant-mixed-green-salad-bukVEcdLfJg" },
  { restaurant: "bistro-classen", dish: "bearnaise", photographer: "Kasper Mundt-Nielsen", licence: "Unsplash License", source: "https://unsplash.com/photos/a-plate-of-food-on-a-wooden-table-dTRtsvWL4jU" },
  { restaurant: "bistro-classen", dish: "creme-brulee", photographer: "Max Griss", licence: "Unsplash License", source: "https://unsplash.com/photos/white-ceramic-bowl-with-brown-soup-Wp7ZsJYWP0M" },
  { restaurant: "bistro-classen", dish: "chokoladekage", photographer: "yiseul han", licence: "Unsplash License", source: "https://unsplash.com/photos/a-slice-of-chocolate-cake-on-a-white-plate-_K-yx6wIgt8" },
  { restaurant: "bistro-classen", dish: "stjerneskud", photographer: "Im euisook", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-plate-of-food-with-shrimp-KBvVbAlQPrk" },
  { restaurant: "bistro-classen", dish: "frikadeller", photographer: "Valeria Boltneva", licence: "Pexels License", source: "https://www.pexels.com/photo/meat-on-plate-15389369/" },
  { restaurant: "bistro-classen", dish: "pariserbof", photographer: "Nadin Sh", licence: "Pexels License", source: "https://www.pexels.com/photo/steak-tartare-and-fries-on-elegant-plate-35981925/" },
  { restaurant: "bistro-classen", dish: "fiskefrikadeller", photographer: "Andi Farruku", licence: "Pexels License", source: "https://www.pexels.com/photo/a-close-up-shot-of-fried-fish-cakes-on-a-wooden-board-8732583/" },
  { restaurant: "bistro-classen", dish: "smorrebrod-trio", photographer: "Luna Lovegood", licence: "Pexels License", source: "https://www.pexels.com/photo/healthy-sandwiches-on-table-4087573/" },
  { restaurant: "bistro-classen", dish: "stegt-flaesk", photographer: "Hans Heemsbergen", licence: "Pexels License", source: "https://www.pexels.com/photo/close-up-of-sizzling-bacon-strips-in-pan-32651605/" },
  { restaurant: "bistro-classen", dish: "torsk", photographer: "Nadin Sh", licence: "Pexels License", source: "https://www.pexels.com/photo/gourmet-cod-with-mushrooms-and-peas-38995738/" },
  { restaurant: "bistro-classen", dish: "koldskal", photographer: "Alp Yıldızlar", licence: "Pexels License", source: "https://www.pexels.com/photo/glass-bowl-with-soup-on-table-14994702/" },
  { restaurant: "bistro-classen", dish: "hyldeblomst", photographer: "Hanne Hoogendam", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-glass-cup-with-infused-juice-b5q-4LqjZKQ" },
  { restaurant: "bistro-classen", dish: "cola", photographer: "Brandee Taylor", licence: "Unsplash License", source: "https://unsplash.com/photos/cola-pouring-into-a-glass-with-ice-uurg0rkdNjE" },
  { restaurant: "bistro-classen", dish: "faxe", photographer: "engin akyurt", licence: "Unsplash License", source: "https://unsplash.com/photos/a-close-up-of-a-drink-with-a-slice-of-lemon-5aWjIt6VsAI" },
  { restaurant: "bistro-classen", dish: "pilsner", photographer: "Georg Pflueger", licence: "Unsplash License", source: "https://unsplash.com/photos/clear-drinking-glass-with-beer-SuYmo6dkOjI" },
  { restaurant: "bistro-classen", dish: "rodvin", photographer: "Brett Jordan", licence: "Unsplash License", source: "https://unsplash.com/photos/bottle-of-red-wine-next-to-a-full-glass-MHa-6Tnnbqo" },
]

/** The photo folder, from the source tree or the staging build. */
export function demoDishPhotoDirectory(cwd = process.cwd(), here = __dirname) {
  const { restaurant, dish } = DEMO_DISH_PHOTOS[0]
  return findDemoPhotoDirectory(
    "dishes",
    `${restaurant}/${dish}.webp`,
    cwd,
    here,
  )
}

export type DemoDishPhotoResult = {
  /** `restaurant/dish` keys. */
  added: string[]
  replaced: string[]
  kept: string[]
  /** On the plan but not on this database's published menu. */
  not_found: string[]
  /** Restaurant names not on this database. */
  missing: string[]
  /** Restaurant names without authorized staff to act as. */
  no_staff: string[]
}

/** The plan's Restaurant on this database: its staging id first, then its name. */
async function findRestaurant(
  service: RestaurantModuleService,
  plan: DemoWorldRestaurant,
) {
  const [byId] = plan.existing_id
    ? await service.listRestaurants({ id: plan.existing_id }, { take: 1 })
    : []
  if (byId) return byId
  const [byName] = await service.listRestaurants(
    { name: plan.name },
    { take: 1 },
  )
  return byName
}

/** One Restaurant's dish photos, acting as `staff_id`. */
async function seedRestaurantDishPhotos(
  container: MedusaContainer,
  input: {
    plan: DemoWorldRestaurant
    restaurant_id: string
    staff_id: string
    replace: boolean
    directory: string
  },
  result: DemoDishPhotoResult,
) {
  const { plan, restaurant_id, staff_id, replace, directory } = input
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const menu = (await readRestaurantWithMenu(container, restaurant_id))?.menu
  const published = new Map(
    (menu ?? []).flatMap(({ dishes }) =>
      dishes.map((dish) => [dish.name.da, dish] as const),
    ),
  )
  const planned = new Map(
    plan.menu.flatMap(({ dishes }) =>
      dishes.map((dish) => [dish.key, dish] as const),
    ),
  )
  const withPhoto = new Set(
    (
      await service.listPhotoAttachments(
        { restaurant_id, kind: "dish" },
        { take: null, select: ["resource_id"] },
      )
    ).map(({ resource_id }) => resource_id),
  )
  for (const photo of DEMO_DISH_PHOTOS) {
    if (photo.restaurant !== plan.key) continue
    const label = `${photo.restaurant}/${photo.dish}`
    const name = planned.get(photo.dish)?.name.da
    const dish = name === undefined ? undefined : published.get(name)
    if (!dish) {
      result.not_found.push(label)
      continue
    }
    const existing = withPhoto.has(dish.id)
    if (existing && !replace) {
      result.kept.push(label)
      continue
    }
    await attachFirstPhotoWorkflow(container).run({
      input: {
        restaurant_id,
        resource_id: dish.id,
        kind: "dish",
        staff_id,
        revision: dish.revision,
        request_id: randomUUID(),
        content: readFileSync(join(directory, `${label}.webp`)).toString(
          "base64",
        ),
        action: "attach",
        is_seed: true,
      },
    })
    ;(existing ? result.replaced : result.added).push(label)
  }
}

/**
 * Gives the prime Restaurants' dishes their photos through the photo
 * workflow the partner app uses, as one of the Restaurant's authorized
 * staff. A dish is found by the plan's Danish name, as the demo world seed
 * finds it. A dish that has a photo keeps it unless `replace` is set, so a
 * rerun adds nothing.
 *
 * Only call this from a seed script after `syntheticSeedAllowed` accepted
 * the database: it sets `is_seed`, which lets one run add more than the daily
 * 20 photos. Every other check of the workflow still applies.
 */
export async function seedDemoDishPhotos(
  container: MedusaContainer,
  { replace = false }: { replace?: boolean } = {},
): Promise<DemoDishPhotoResult> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const directory = demoDishPhotoDirectory()
  const result: DemoDishPhotoResult = {
    added: [],
    replaced: [],
    kept: [],
    not_found: [],
    missing: [],
    no_staff: [],
  }
  const keys = new Set(DEMO_DISH_PHOTOS.map(({ restaurant }) => restaurant))
  for (const plan of DEMO_WORLD_RESTAURANTS.filter(({ key }) =>
    keys.has(key),
  )) {
    const restaurant = await findRestaurant(service, plan)
    if (!restaurant) {
      result.missing.push(plan.name)
      continue
    }
    const [staff] = await service.listRestaurantStaffs(
      { restaurant_id: restaurant.id, status: "authorized" },
      { take: 1, select: ["id"] },
    )
    if (!staff) {
      result.no_staff.push(plan.name)
      continue
    }
    await seedRestaurantDishPhotos(
      container,
      {
        plan,
        restaurant_id: restaurant.id,
        staff_id: staff.id,
        replace,
        directory,
      },
      result,
    )
  }
  return result
}

/** One line per outcome, for the seed's log. */
export function describeDemoDishPhotos(result: DemoDishPhotoResult) {
  const line = (label: string, names: string[]) =>
    names.length ? `  ${label} (${names.length}): ${names.join(", ")}` : null
  return [
    "Demo dish photos:",
    line("added", result.added),
    line("replaced", result.replaced),
    line("kept their photo", result.kept),
    line("not on the published menu", result.not_found),
    line("Restaurants not on this database", result.missing),
    line("Restaurants skipped, no authorized staff", result.no_staff),
  ]
    .filter(Boolean)
    .join("\n")
}
