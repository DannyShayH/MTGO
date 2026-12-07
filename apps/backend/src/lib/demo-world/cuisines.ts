import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import type { RestaurantCuisine } from "../../workflows/restaurants/cuisines"
import { setRestaurantCuisinesWorkflow } from "../../workflows/restaurants"

/**
 * The cuisines of every staging Restaurant (#279), found by name as the demo
 * covers are, so the homepage chips have something to filter.
 */
export const DEMO_CUISINES: Record<string, RestaurantCuisine[]> = {
  "Addis Café": ["african", "cafe"],
  "Aloha Bowl Christianshavn": ["asian", "seafood"],
  "Anatolia Grill": ["middle_eastern", "grill"],
  "Athena Taverna": ["mediterranean"],
  "Baan Thai Køkken": ["asian", "thai"],
  "Bella Napoli": ["pizza", "italian"],
  "Bistro Classen": ["danish"],
  "Bodega Burger": ["burger"],
  "Ceviche Lima": ["latin_american", "seafood"],
  "Curry Huset": ["indian"],
  "Dosa Darbar": ["indian", "vegetarian"],
  "Fjordens Fiskebar": ["danish", "seafood"],
  "Golden Lotus Dim Sum": ["asian"],
  "Grønt & Godt": ["vegetarian"],
  "Kaiyo Sushi": ["sushi", "asian"],
  "Khachapuri House": ["cafe"],
  "Madam Grøn Smørrebrød": ["danish"],
  "Mezze Vesterbro": ["middle_eastern", "vegetarian"],
  "Pizzabageriet Frederiksberg": ["pizza"],
  "Pizzeria Latiner": ["pizza", "italian"],
  "Ramen Koji": ["asian"],
  "Restaurant Scarpetta": ["italian"],
  "Sabai Thai Christianshavn": ["asian", "thai"],
  "Saigon Street Kitchen": ["asian"],
  "Seoul Kitchen Amager": ["asian"],
  "Shiraz Grill": ["middle_eastern", "grill"],
  "Shuk Falafel": ["middle_eastern", "vegetarian"],
  "Smokehouse Sydhavn": ["grill", "burger"],
  "Tapería Valby": ["mediterranean"],
  "Taqueria Maíz": ["latin_american"],
}

export type DemoCuisineResult = {
  set: string[]
  kept: string[]
  missing: string[]
}

/**
 * Sets each listed Restaurant's cuisines through the same workflow staff
 * changes go through. A Restaurant that already has cuisines keeps them, so
 * staff choices survive a rerun, unless `replace` is set.
 */
export async function seedDemoCuisines(
  container: MedusaContainer,
  { replace = false }: { replace?: boolean } = {},
): Promise<DemoCuisineResult> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const result: DemoCuisineResult = { set: [], kept: [], missing: [] }
  for (const [name, cuisines] of Object.entries(DEMO_CUISINES)) {
    const [restaurant] = await service.listRestaurants(
      { name },
      { take: 1, select: ["id", "cuisines"] },
    )
    if (!restaurant) {
      result.missing.push(name)
      continue
    }
    if (restaurant.cuisines?.length && !replace) {
      result.kept.push(name)
      continue
    }
    await setRestaurantCuisinesWorkflow(container).run({
      input: { restaurant_id: restaurant.id, cuisines },
    })
    result.set.push(name)
  }
  return result
}

/** One line per outcome, for the seed's log. */
export function describeDemoCuisines(result: DemoCuisineResult) {
  const line = (label: string, names: string[]) =>
    names.length ? `  ${label} (${names.length}): ${names.join(", ")}` : null
  return [
    "Demo cuisines:",
    line("set", result.set),
    line("kept their cuisines", result.kept),
    line("not on this database", result.missing),
  ]
    .filter(Boolean)
    .join("\n")
}
