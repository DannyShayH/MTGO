import { existsSync, readdirSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { sidebar } from "./sidebar.ts"

const docsDir = fileURLToPath(new URL("./content/docs/", import.meta.url))

// scripts/copy-root-docs.ts writes these pages on every build from the
// glossary, the case and the dependency graph; the copies are git-ignored, so
// a fresh checkout has only their sources.
const copied = [
  "architecture/glossary",
  "architecture/dependency-graph",
  ...(existsSync(new URL("../../../docs/case.md", import.meta.url))
    ? ["product/case"]
    : []),
]

/** The page slugs Starlight serves from one content folder, not its subfolders. */
function pagesIn(section: string) {
  const pages = readdirSync(`${docsDir}${section}`)
    .map((file) => file.match(/^(.+)\.mdx?$/)?.[1])
    .filter((name) => name !== undefined)
    .map((name) => (name === "index" ? section : `${section}/${name}`))
  const fromRoot = copied.filter((slug) => slug.startsWith(`${section}/`))
  return [...new Set([...pages, ...fromRoot])]
}

/** Every slug the sidebar links to, as often as it appears. */
function slugsIn(items: unknown[]): string[] {
  return items.flatMap((item) => {
    if (typeof item === "string") return [item]
    const entry = item as { slug?: string; items?: unknown[] }
    if (entry.slug) return [entry.slug]
    return entry.items ? slugsIn(entry.items) : []
  })
}

/** The sidebar entry of the section whose overview page is `section`. */
function sectionOf(section: string) {
  return (sidebar as unknown[] as { items?: unknown[] }[]).find(
    ({ items }) => items && slugsIn(items).includes(section),
  ) as { items: unknown[] }
}

// These sections list their pages by hand, so a new page must be placed in
// the sidebar or it would be missing from the navigation. (Architecture's
// decisions and modules folders are listed by folder.)
describe.each(["product", "quality", "architecture"])(
  "the %s sidebar",
  (section) => {
    it("lists every page of the section exactly once", () => {
      expect(slugsIn(sectionOf(section).items).sort()).toEqual(
        pagesIn(section).sort(),
      )
    })
  },
)

describe.each(["product", "quality"])("the %s sidebar", (section) => {
  const entry = sectionOf(section)

  it("groups the pages below the overview", () => {
    const [overview, ...groups] = entry.items
    expect(overview).toMatchObject({ slug: section })
    expect(groups.length).toBeGreaterThan(1)
    for (const entry of groups) expect(entry).toHaveProperty("items")
  })
})
