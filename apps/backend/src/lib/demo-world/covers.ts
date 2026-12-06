import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { attachFirstPhotoWorkflow } from "../../workflows/photos"
import { createAuthorizedStaffWorkflow } from "../../workflows/restaurant-staff"
import { ensureDemoLogin } from "./login"

/**
 * One cover photo per staging Restaurant (#278), found by the Restaurant's
 * name. The files in `covers/` are real photographs under the Unsplash
 * License, cut to 1280×720 WebP; `covers/CREDITS.md` names each photographer.
 */
export type DemoCover = {
  restaurant: string
  file: string
  photographer: string
  source: string
}

const unsplash = (slug: string) => `https://unsplash.com/photos/${slug}`

export const DEMO_COVERS: DemoCover[] = [
  {
    restaurant: "Addis Café",
    file: "addis-cafe.webp",
    photographer: "Zoshua Colah",
    source: unsplash("hands-cooking-flatbread-on-a-large-griddle-xWJ5bjvyrv4"),
  },
  {
    restaurant: "Aloha Bowl Christianshavn",
    file: "aloha-bowl-christianshavn.webp",
    photographer: "Sergio Mena Ferreira",
    source: unsplash(
      "a-colorful-poke-bowl-with-tuna-avocado-and-edamame-ounjBTyK6VY",
    ),
  },
  {
    restaurant: "Anatolia Grill",
    file: "anatolia-grill.webp",
    photographer: "Suad Kamardeen",
    source: unsplash("roasted-meat-dish-3lnsCAQm23U"),
  },
  {
    restaurant: "Athena Taverna",
    file: "athena-taverna.webp",
    photographer: "Loes Klinker",
    source: unsplash(
      "sliced-tomato-and-cucumber-on-white-ceramic-plate-JXcgx_U7eh4",
    ),
  },
  {
    restaurant: "Baan Thai Køkken",
    file: "baan-thai-kokken.webp",
    photographer: "Alexandra Tran",
    source: unsplash("a-wooden-table-topped-with-plates-of-food-VW0bzb90oMA"),
  },
  {
    restaurant: "Bella Napoli",
    file: "bella-napoli.webp",
    photographer: "Nik Owens",
    source: unsplash("pizza-on-brown-wooden-table-40OJLYVWeeM"),
  },
  {
    restaurant: "Bistro Classen",
    file: "bistro-classen.webp",
    photographer: "Tim Toomey",
    source: unsplash("grilled-meat-on-white-ceramic-plate-pe9dvM1rQkM"),
  },
  {
    restaurant: "Bodega Burger",
    file: "bodega-burger.webp",
    photographer: "Jonathan Borba",
    source: unsplash("burger-with-fries-8l8Yl2ruUsg"),
  },
  {
    restaurant: "Ceviche Lima",
    file: "ceviche-lima.webp",
    photographer: "Shelley M",
    source: unsplash(
      "tuna-tartare-with-mango-cucumber-and-lime-on-a-tostada-DBQYSAf0sak",
    ),
  },
  {
    restaurant: "Curry Huset",
    file: "curry-huset.webp",
    photographer: "amirali mirhashemian",
    source: unsplash("roti-and-meat-slices-with-sauce-on-plate-ZSukCSw5VV4"),
  },
  {
    restaurant: "Fjordens Fiskebar",
    file: "fjordens-fiskebar.webp",
    photographer: "Nick Fewings",
    source: unsplash("baked-food-and-fried-potatoes-on-blue-plate-hfK401V_NXk"),
  },
  {
    restaurant: "Frederiksberg Curry House",
    file: "frederiksberg-curry-house.webp",
    photographer: "Mohammad Fahim",
    source: unsplash(
      "creamy-chicken-curry-with-fresh-mint-and-naan-bread-vl2y3qoKq3E",
    ),
  },
  {
    restaurant: "Golden Lotus Dim Sum",
    file: "golden-lotus-dim-sum.webp",
    photographer: "Fenghua",
    source: unsplash(
      "steamed-dumplings-in-bamboo-baskets-at-a-market-Q3ONsRgRlUc",
    ),
  },
  {
    restaurant: "Grønt & Godt",
    file: "gront-og-godt.webp",
    photographer: "Frames For Your Heart",
    source: unsplash(
      "sliced-vegetables-and-fruits-on-black-ceramic-plate-AUlyA3qaHJQ",
    ),
  },
  {
    restaurant: "Kaiyo Sushi",
    file: "kaiyo-sushi.webp",
    photographer: "Riccardo Bergamini",
    source: unsplash("food-photography-of-varieties-of-sushies-O2yNzXdqOu0"),
  },
  {
    restaurant: "Khachapuri House",
    file: "khachapuri-house.webp",
    photographer: "Charlie Harland",
    source: unsplash(
      "khachapuri-a-georgian-bread-dish-sits-on-a-plate-a62Q3Hk6ozk",
    ),
  },
  {
    restaurant: "Madam Grøn Smørrebrød",
    file: "madam-gron-smorrebrod.webp",
    photographer: "Ola Mishchenko",
    source: unsplash("assorted-foods-VRB1LJoTZ6w"),
  },
  {
    restaurant: "Mezze Vesterbro",
    file: "mezze-vesterbro.webp",
    photographer: "Adhitya Sibikumar",
    source: unsplash("hummus-with-roasted-eggplant-and-pita-bread-NAx5mJt4Ibc"),
  },
  {
    restaurant: "Phở & Bánh Mì Vesterbro",
    file: "pho-og-banh-mi-vesterbro.webp",
    photographer: "Jamie Trinh",
    source: unsplash("a-meal-of-pho-banh-mi-and-orange-juice-FZRZev12J8Q"),
  },
  {
    restaurant: "Pizzabageriet Frederiksberg",
    file: "pizzabageriet-frederiksberg.webp",
    photographer: "Tamas Pap",
    source: unsplash("pepperoni-pizza-slices-on-orange-XLmhRnV8yuc"),
  },
  {
    restaurant: "Pizzeria Latiner",
    file: "pizzeria-latiner.webp",
    photographer: "Aurélien Lemasson-Théobald",
    source: unsplash("round-cooked-pizza-x00CzBt4Dfk"),
  },
  {
    restaurant: "Ramen Koji",
    file: "ramen-koji.webp",
    photographer: "Huyen Bui",
    source: unsplash(
      "a-bowl-of-ramen-with-meat-eggs-noodles-and-vegetables-NHEL1M1Cv-A",
    ),
  },
  {
    restaurant: "Restaurant Scarpetta",
    file: "restaurant-scarpetta.webp",
    photographer: "Danijela Prijovic",
    source: unsplash(
      "pasta-with-red-sauce-on-white-ceramic-round-plate-qits91IZv1o",
    ),
  },
  {
    restaurant: "Sabai Thai Christianshavn",
    file: "sabai-thai-christianshavn.webp",
    photographer: "B R A Y D E N",
    source: unsplash("a-blue-bowl-filled-with-meat-and-vegetables-LFbkWC3n2QQ"),
  },
  {
    restaurant: "Saigon Street Kitchen",
    file: "saigon-street-kitchen.webp",
    photographer: "You Le",
    source: unsplash(
      "a-bowl-of-vietnamese-pho-with-beef-and-noodles-i5OO8PJQ-HY",
    ),
  },
  {
    restaurant: "Seoul Kitchen Amager",
    file: "seoul-kitchen-amager.webp",
    photographer: "Jakub Kapusnak",
    source: unsplash("multiple-dishes-field-bowls-on-table-4f4YZfDMLeU"),
  },
  {
    restaurant: "Shiraz Grill",
    file: "shiraz-grill.webp",
    photographer: "Zion C",
    source: unsplash(
      "a-table-laden-with-various-middle-eastern-dishes-and-drinks-cwuGQc5Rvkk",
    ),
  },
  {
    restaurant: "Shuk Falafel",
    file: "shuk-falafel.webp",
    photographer: "Anton",
    source: unsplash("fried-food-on-white-ceramic-bowl-pQnsKWk5ljQ"),
  },
  {
    restaurant: "Smokehouse Sydhavn",
    file: "smokehouse-sydhavn.webp",
    photographer: "Brian Wegman",
    source: unsplash("a-rack-of-ribs-cooking-on-a-grill-QtLYiB6P-KM"),
  },
  {
    restaurant: "Smørrebrød ved Søerne",
    file: "smorrebrod-ved-soerne.webp",
    photographer: "Gennady Zakharin",
    source: unsplash("two-open-faced-sandwiches-with-egg-and-meat-BgvM2W1llAo"),
  },
  {
    restaurant: "Tapería Valby",
    file: "taperia-valby.webp",
    photographer: "Dina Spencer",
    source: unsplash(
      "a-brown-bowl-filled-with-green-peppers-on-top-of-a-white-plate-6_n2zVOCyhU",
    ),
  },
  {
    restaurant: "Taqueria Maíz",
    file: "taqueria-maiz.webp",
    photographer: "Jeswin Thomas",
    source: unsplash("beef-tacos-with-onion-and-cilantro-z_PfaGzeN9E"),
  },
  {
    restaurant: "Trattoria Sankt Hans",
    file: "trattoria-sankt-hans.webp",
    photographer: "Aurora Song",
    source: unsplash(
      "a-plate-of-spaghetti-with-tomato-sauce-and-grated-cheese-uFHgoz2lnZQ",
    ),
  },
]

/**
 * The cover files sit next to the source. `medusa exec` of the TypeScript
 * source finds them beside this file; the staging image runs the compiled
 * build from `apps/backend/.medusa/server`, which carries no images, so the
 * source tree two levels up is tried too.
 */
export function demoCoverDirectory(cwd = process.cwd(), here = __dirname) {
  return findDemoPhotoDirectory("covers", DEMO_COVERS[0].file, cwd, here)
}

/** The demo photo folder `folder` that holds `probe`, from source or build. */
export function findDemoPhotoDirectory(
  folder: string,
  probe: string,
  cwd = process.cwd(),
  here = __dirname,
) {
  const found = [
    join(here, folder),
    join(cwd, "src/lib/demo-world", folder),
    join(cwd, "../../src/lib/demo-world", folder),
  ].find((dir) => existsSync(join(dir, probe)))
  if (!found)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Demo photos not found: ${folder}`,
    )
  return found
}

export type DemoCoverResult = {
  added: string[]
  replaced: string[]
  kept: string[]
  missing: string[]
  staff_added: string[]
  no_staff: string[]
}

/** The demo world's login settings, used for a missing staff member. */
export type DemoStaffLogin = { password: string; domain: string }

/** The demo login of a Restaurant's staff member: `staff.<file name>@<domain>`. */
export const demoCoverStaffEmail = (cover: DemoCover, domain: string) =>
  `staff.${cover.file.replace(/\.webp$/, "")}@${domain}`

/**
 * Reads DEMO_WORLD_PASSWORD and DEMO_WORLD_EMAIL_DOMAIN, as the demo world
 * seed does; without them no staff member is created.
 */
export function demoStaffLoginFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): DemoStaffLogin | undefined {
  const password = env.DEMO_WORLD_PASSWORD ?? ""
  const domain = env.DEMO_WORLD_EMAIL_DOMAIN?.trim().toLowerCase() ?? ""
  if (password.length < 8 || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain))
    return undefined
  return { password, domain }
}

/** An authorized staff member who signs in with the demo password. */
async function ensureCoverStaff(
  container: MedusaContainer,
  restaurant_id: string,
  cover: DemoCover,
  login: DemoStaffLogin,
) {
  const email = demoCoverStaffEmail(cover, login.domain)
  const identity = await ensureDemoLogin(
    container,
    "emailpass",
    email,
    login.password,
  )
  const { result } = await createAuthorizedStaffWorkflow(container).run({
    input: {
      restaurant_id,
      name: `${cover.restaurant} staff`,
      email,
      auth_identity_id: identity.id,
    },
  })
  return result.id
}

/**
 * Gives every listed Restaurant its cover through the same photo workflow the
 * partner app uses (processing, quota and history included), acting as one
 * of its authorized staff, so no sign-in is needed. A Restaurant without
 * authorized staff first gets a demo staff member when `staff` login settings
 * are given, and is skipped otherwise. A Restaurant that already has a cover
 * keeps it unless `replace` is set; a rerun adds nothing new.
 */
export async function seedDemoCovers(
  container: MedusaContainer,
  {
    replace = false,
    staff: login,
  }: { replace?: boolean; staff?: DemoStaffLogin } = {},
): Promise<DemoCoverResult> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const dir = demoCoverDirectory()
  const result: DemoCoverResult = {
    added: [],
    replaced: [],
    kept: [],
    missing: [],
    staff_added: [],
    no_staff: [],
  }
  for (const cover of DEMO_COVERS) {
    const [restaurant] = await service.listRestaurants(
      { name: cover.restaurant },
      { take: 1, select: ["id", "cover_revision"] },
    )
    if (!restaurant) {
      result.missing.push(cover.restaurant)
      continue
    }
    const [existing] = await service.listPhotoAttachments(
      { restaurant_id: restaurant.id, kind: "cover" },
      { take: 1, select: ["id"] },
    )
    if (existing && !replace) {
      result.kept.push(cover.restaurant)
      continue
    }
    const [staff] = await service.listRestaurantStaffs(
      { restaurant_id: restaurant.id, status: "authorized" },
      { take: 1, select: ["id"] },
    )
    let staff_id = staff?.id
    if (!staff_id && login) {
      staff_id = await ensureCoverStaff(container, restaurant.id, cover, login)
      result.staff_added.push(cover.restaurant)
    }
    if (!staff_id) {
      result.no_staff.push(cover.restaurant)
      continue
    }
    await attachFirstPhotoWorkflow(container).run({
      input: {
        restaurant_id: restaurant.id,
        resource_id: restaurant.id,
        kind: "cover",
        staff_id,
        revision: restaurant.cover_revision,
        request_id: randomUUID(),
        content: readFileSync(join(dir, cover.file)).toString("base64"),
        action: "attach",
      },
    })
    ;(existing ? result.replaced : result.added).push(cover.restaurant)
  }
  return result
}

/** One line per outcome, for the seed's log. */
export function describeDemoCovers(result: DemoCoverResult) {
  const line = (label: string, names: string[]) =>
    names.length ? `  ${label} (${names.length}): ${names.join(", ")}` : null
  return [
    "Demo covers:",
    line("added", result.added),
    line("replaced", result.replaced),
    line("kept their cover", result.kept),
    line("not on this database", result.missing),
    line(
      "got a demo staff member (signs in with DEMO_WORLD_PASSWORD)",
      result.staff_added,
    ),
    line(
      "skipped, no authorized staff (set DEMO_WORLD_PASSWORD and DEMO_WORLD_EMAIL_DOMAIN)",
      result.no_staff,
    ),
  ]
    .filter(Boolean)
    .join("\n")
}
