import { execFileSync } from "node:child_process"
import { resolveExecutable } from "./resolve-executable.mjs"
import { fileURLToPath } from "node:url"

const NO_JOURNEY = []
const PARTNER_ALL = [["partner", "*"]]
const STOREFRONT_ALL = [["storefront", "*"]]

/**
 * The browser journeys of a changed file: the first rule it matches decides.
 * A file no rule matches selects everything.
 */
const RULES = [
  {
    when: (file) =>
      /^(docs\/|apps\/docs\/|\.dict\/)/.test(file) || /\.(md|mdx)$/.test(file),
    journeys: NO_JOURNEY,
  },
  {
    when: (file) =>
      /^apps\/(partner|storefront)\/e2e\/[^/]+\.spec\.ts$/.test(file),
    journeys: (file) => {
      const [, app, , name] = file.split("/")
      return [[app, name]]
    },
  },
  { when: (file) => /^apps\/partner\//.test(file), journeys: PARTNER_ALL },
  {
    when: (file) => /^apps\/storefront\//.test(file),
    journeys: STOREFRONT_ALL,
  },
  {
    when: (file) =>
      /^packages\/i18n\/src\/(menu|dishes|categories|messages)\.ts$/.test(file),
    journeys: PARTNER_ALL,
  },
  {
    when: (file) => /^packages\/i18n\/src\/customer-menu\.ts$/.test(file),
    journeys: [["storefront", "restaurant-menu.spec.ts"]],
  },
  {
    when: (file) => /^packages\/i18n\/src\/customer-auth\.ts$/.test(file),
    journeys: [["storefront", "customer-auth.spec.ts"]],
  },
  {
    when: (file, files) =>
      file === "packages/i18n/src/index.ts" &&
      files.some(
        (name) =>
          name !== file &&
          name.startsWith("packages/i18n/src/") &&
          !name.includes("__tests__"),
      ),
    journeys: NO_JOURNEY,
  },
  {
    when: (file) =>
      /^packages\/i18n\/src\/__tests__\//.test(file) ||
      /^apps\/backend\/integration-tests\//.test(file) ||
      /\/__tests__\//.test(file),
    journeys: NO_JOURNEY,
  },
  {
    when: (file) =>
      /^apps\/backend\/src\/(api\/store\/(restaurants|postal-codes)\/|workflows\/restaurants\/(steps\/browse-restaurants|delivery-area-match)\.ts)/.test(
        file,
      ),
    journeys: [
      ["storefront", "restaurant-browsing.spec.ts", "restaurant-menu.spec.ts"],
    ],
  },
  {
    when: (file) =>
      /^packages\/i18n\/src\/(customer-home|customer-navigation)\.ts$/.test(
        file,
      ),
    journeys: [["storefront", "restaurant-browsing.spec.ts"]],
  },
  {
    when: (file) =>
      /^apps\/backend\/src\/(workflows\/menu|api\/partner\/restaurants\/.*\/(dishes|categories)|links\/menu)/.test(
        file,
      ),
    journeys: [
      [
        "partner",
        "menu-dishes.spec.ts",
        "menu-categories.spec.ts",
        "food-catalogue.spec.ts",
        "restaurant-opening.spec.ts",
      ],
      ["storefront", "restaurant-menu.spec.ts", "restaurants.admin.spec.ts"],
    ],
  },
]

/** Unknown runtime changes select everything; docs never trigger browser journeys. */
export function selectBrowserTests(files) {
  const selection = { partner: [], storefront: [], admin: false }
  const add = (app, ...tests) => {
    if (tests.includes("*")) {
      selection[app] = ["*"]
      return
    }
    if (!selection[app].includes("*"))
      selection[app] = [...new Set([...selection[app], ...tests])].sort(
        (a, b) => a.localeCompare(b),
      )
  }
  for (const file of files) {
    const rule = RULES.find(({ when }) => when(file, files))
    if (!rule) {
      selection.partner = ["*"]
      selection.storefront = ["*"]
      selection.admin = true
      continue
    }
    const journeys =
      typeof rule.journeys === "function" ? rule.journeys(file) : rule.journeys
    for (const [app, ...tests] of journeys) add(app, ...tests)
  }
  return selection
}

export function changedFiles(base = "origin/main") {
  const read = (...args) =>
    execFileSync(resolveExecutable("git"), args, { encoding: "utf8" })
      .split("\n")
      .filter(Boolean)
  return [
    ...new Set([
      ...read("diff", "--name-only", `${base}...HEAD`),
      ...read("diff", "--name-only", "HEAD"),
      ...read("ls-files", "--others", "--exclude-standard"),
    ]),
  ]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let selection
  try {
    selection = selectBrowserTests(changedFiles(process.env.BROWSER_TEST_BASE))
  } catch {
    selection = { partner: ["*"], storefront: ["*"], admin: true }
  }
  if (process.env.BROWSER_TEST_ALL === "1")
    selection = { partner: ["*"], storefront: ["*"], admin: true }
  console.log(JSON.stringify(selection))
}
