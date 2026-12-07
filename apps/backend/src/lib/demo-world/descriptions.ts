import type { MedusaContainer } from "@medusajs/framework/types"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { setRestaurantDescriptionWorkflow } from "../../workflows/restaurants"

/**
 * One Danish and English sentence for every staging Restaurant (#284), found
 * by name as the demo covers and cuisines are. The menu shows it under the
 * Restaurant's name.
 */
export const DEMO_DESCRIPTIONS: Record<string, { da: string; en: string }> = {
  "Addis Café": {
    da: "Etiopisk kaffe og injera med linser, krydret oksekød og grøntsager, delt fra samme fad.",
    en: "Ethiopian coffee and injera with lentils, spiced beef and vegetables, shared from one platter.",
  },
  "Aloha Bowl Christianshavn": {
    da: "Pokébowls med frisk tun og laks, ris, avocado og edamame, samlet som du vil have dem.",
    en: "Poke bowls with fresh tuna and salmon, rice, avocado and edamame, built the way you like.",
  },
  "Anatolia Grill": {
    da: "Tyrkiske kebabspyd og köfte grillet over trækul, med bulgur, yoghurt og varmt fladbrød.",
    en: "Turkish kebab skewers and köfte grilled over charcoal, with bulgur, yoghurt and warm flatbread.",
  },
  "Athena Taverna": {
    da: "Græsk taverna med souvlaki, moussaka og en stor salat med feta, oliven og tomat.",
    en: "A Greek taverna with souvlaki, moussaka and a big salad of feta, olives and tomato.",
  },
  "Baan Thai Køkken": {
    da: "Thailandsk husmandskost: grøn karry, pad thai og papayasalat, så stærk som du beder om.",
    en: "Thai home cooking: green curry, pad thai and papaya salad, as hot as you ask for.",
  },
  "Bella Napoli": {
    da: "Napolitansk pizza fra stenovnen med San Marzano-tomater og fior di latte.",
    en: "Neapolitan pizza from the stone oven with San Marzano tomatoes and fior di latte.",
  },
  "Bistro Classen": {
    da: "Dansk bistro med frikadeller, stegt flæsk med persillesovs og dagens fisk.",
    en: "A Danish bistro with meatballs, crispy pork with parsley sauce and the fish of the day.",
  },
  "Bodega Burger": {
    da: "Smashburgere af dansk oksekød i brioche, med hjemmeskårne pommes frites.",
    en: "Smash burgers of Danish beef in brioche buns, with hand-cut fries.",
  },
  "Ceviche Lima": {
    da: "Peruviansk ceviche med limemarineret fisk, majs og sød kartoffel, plus grillet kylling.",
    en: "Peruvian ceviche of lime-cured fish with corn and sweet potato, plus grilled chicken.",
  },
  "Curry Huset": {
    da: "Nordindiske karryretter fra tandoorovnen, med naan og basmatiris lavet hver dag.",
    en: "North Indian curries from the tandoor, with naan and basmati rice made every day.",
  },
  "Dosa Darbar": {
    da: "Sydindiske dosaer, karryretter og hjemmelavede chutneyer på Nørrebro.",
    en: "South Indian dosas, curries and homemade chutneys in Nørrebro.",
  },
  "Fjordens Fiskebar": {
    da: "Fisk og skaldyr fra de danske farvande: fiskefrikadeller, rejer og dagens fangst.",
    en: "Fish and seafood from Danish waters: fish cakes, prawns and the catch of the day.",
  },
  "Frederiksberg Curry House": {
    da: "Butter chicken, rogan josh og palak paneer med hvidløgsnaan, samosaer og mango lassi.",
    en: "Butter chicken, rogan josh and palak paneer with garlic naan, samosas and mango lassi.",
  },
  "Golden Lotus Dim Sum": {
    da: "Kantonesisk dim sum i bambuskurve: har gow, siu mai og bløde boller med char siu.",
    en: "Cantonese dim sum in bamboo baskets: har gow, siu mai and soft char siu buns.",
  },
  "Grønt & Godt": {
    da: "Vegetarisk køkken med årstidens grøntsager, bælgfrugter og korn i store, mættende skåle.",
    en: "Vegetarian cooking with seasonal vegetables, pulses and grains in big, filling bowls.",
  },
  "Kaiyo Sushi": {
    da: "Sushi rullet til bestillingen: nigiri, maki og sashimi af laks, tun og ål.",
    en: "Sushi rolled to order: nigiri, maki and sashimi of salmon, tuna and eel.",
  },
  "Khachapuri House": {
    da: "Georgisk bageri med khachapuri, ostebrød bagt med æg og smør, og khinkali-dumplings.",
    en: "A Georgian bakery with khachapuri, cheese bread baked with egg and butter, and khinkali dumplings.",
  },
  "Madam Grøn Smørrebrød": {
    da: "Klassisk smørrebrød på rugbrød: æg og rejer, roastbeef og fiskefilet med remoulade.",
    en: "Classic open sandwiches on rye: egg and prawns, roast beef and fish fillet with remoulade.",
  },
  "Mezze Vesterbro": {
    da: "Libanesisk mezze med hummus, falafel, tabbouleh og grillet halloumi til at dele.",
    en: "Lebanese mezze with hummus, falafel, tabbouleh and grilled halloumi to share.",
  },
  "Phở & Bánh Mì Vesterbro": {
    da: "Vietnamesisk phở med oksebouillon, bún chả og sprøde bánh mì med svin eller tofu.",
    en: "Vietnamese beef phở, bún chả and crisp bánh mì with pork or tofu.",
  },
  "Pizzabageriet Frederiksberg": {
    da: "Pizza på surdej, hævet i 48 timer og bagt sprød i bunden.",
    en: "Sourdough pizza, proved for 48 hours and baked with a crisp base.",
  },
  "Pizzeria Latiner": {
    da: "Italiensk pizzeria fra Latinerkvarteret med tynde pizzaer og hjemmelavet pasta.",
    en: "An Italian pizzeria from the Latin Quarter with thin pizzas and homemade pasta.",
  },
  "Ramen Koji": {
    da: "Japansk ramen med bouillon kogt i 12 timer, friske nudler og blødkogt æg.",
    en: "Japanese ramen with a 12-hour broth, fresh noodles and a soft-boiled egg.",
  },
  "Restaurant Scarpetta": {
    da: "Hjemmelavet pasta og napolitansk pizza fra stenovn, lavet fra bunden hver dag.",
    en: "Homemade pasta and Neapolitan pizza from the stone oven, made from scratch every day.",
  },
  "Sabai Thai Christianshavn": {
    da: "Thailandsk gadekøkken med wokretter, karry og nudelsupper fra Christianshavn.",
    en: "Thai street food with stir-fries, curries and noodle soups from Christianshavn.",
  },
  "Saigon Street Kitchen": {
    da: "Vietnamesisk gadekøkken: pho, banh mi og friske forårsruller med urter.",
    en: "Vietnamese street food: pho, banh mi and fresh spring rolls with herbs.",
  },
  "Seoul Kitchen Amager": {
    da: "Koreansk mad fra Amager: bibimbap, sprød koreansk kylling og kimchi lavet i huset.",
    en: "Korean food from Amager: bibimbap, crispy Korean chicken and house-made kimchi.",
  },
  "Shiraz Grill": {
    da: "Persisk grill med kebab af lam og kylling, safranris og grillede tomater.",
    en: "A Persian grill with lamb and chicken kebab, saffron rice and grilled tomatoes.",
  },
  "Shuk Falafel": {
    da: "Sprød falafel og sabich i pita med tahin, pickles og frisk krydderurtesalat.",
    en: "Crisp falafel and sabich in pita with tahini, pickles and fresh herb salad.",
  },
  "Smokehouse Sydhavn": {
    da: "Langtidsrøget brisket og pulled pork fra Sydhavn, med coleslaw og burgere fra grillen.",
    en: "Slow-smoked brisket and pulled pork from Sydhavn, with coleslaw and burgers off the grill.",
  },
  "Smørrebrød ved Søerne": {
    da: "Klassisk smørrebrød med æg og rejer, stjerneskud og roastbeef, og frikadeller til de varme.",
    en: "Classic open sandwiches with egg and shrimp, stjerneskud and roast beef, and meatballs served hot.",
  },
  "Tapería Valby": {
    da: "Spanske tapas med patatas bravas, gambas al ajillo og serranoskinke til at dele.",
    en: "Spanish tapas with patatas bravas, gambas al ajillo and serrano ham to share.",
  },
  "Taqueria Maíz": {
    da: "Mexicanske tacos på majstortillas lavet i huset, med salsa verde og grillet majs.",
    en: "Mexican tacos on house-made corn tortillas, with salsa verde and grilled corn.",
  },
  "Trattoria Sankt Hans": {
    da: "Italiensk trattoria med pizza, carbonara og lasagne al forno, focaccia og tiramisu.",
    en: "Italian trattoria with pizza, carbonara and lasagne al forno, focaccia and tiramisu.",
  },
}

export type DemoDescriptionResult = {
  set: string[]
  kept: string[]
  missing: string[]
}

/**
 * Sets each listed Restaurant's descriptions through the same rules staff
 * changes go through. A Restaurant that already has a description keeps it,
 * so a rerun changes nothing and staff edits survive, unless `replace` is set.
 */
export async function seedDemoDescriptions(
  container: MedusaContainer,
  { replace = false }: { replace?: boolean } = {},
): Promise<DemoDescriptionResult> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const result: DemoDescriptionResult = { set: [], kept: [], missing: [] }
  for (const [name, description] of Object.entries(DEMO_DESCRIPTIONS)) {
    const [restaurant] = await service.listRestaurants(
      { name },
      { take: 1, select: ["id", "description_da", "description_en"] },
    )
    if (!restaurant) {
      result.missing.push(name)
      continue
    }
    if ((restaurant.description_da || restaurant.description_en) && !replace) {
      result.kept.push(name)
      continue
    }
    await setRestaurantDescriptionWorkflow(container).run({
      input: {
        restaurant_id: restaurant.id,
        description_da: description.da,
        description_en: description.en,
      },
    })
    result.set.push(name)
  }
  return result
}

/** One line per outcome, for the seed's log. */
export function describeDemoDescriptions(result: DemoDescriptionResult) {
  const line = (label: string, names: string[]) =>
    names.length ? `  ${label} (${names.length}): ${names.join(", ")}` : null
  return [
    "Demo descriptions:",
    line("set", result.set),
    line("kept their description", result.kept),
    line("not on this database", result.missing),
  ]
    .filter(Boolean)
    .join("\n")
}
