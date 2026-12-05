import { describe, expect, it } from "vitest"
import {
  formatReleaseDate,
  sortReleasesNewestFirst,
  toHeadline,
  toVersion,
} from "./releases.ts"

const release = (id: string, date?: string) => ({
  id,
  data: { releaseDate: date ? new Date(date) : undefined },
})

describe("sortReleasesNewestFirst", () => {
  it.each([
    {
      reason: "newest publish date first",
      pages: [
        release("releases/0-1-0", "2026-11-10"),
        release("releases/0-3-0", "2026-11-20"),
        release("releases/0-2-0", "2026-11-15"),
      ],
      expected: ["releases/0-3-0", "releases/0-2-0", "releases/0-1-0"],
    },
    {
      reason: "same day: higher version first, 0.10.0 before 0.9.0",
      pages: [
        release("releases/0-9-0", "2026-12-01"),
        release("releases/0-10-0", "2026-12-01"),
      ],
      expected: ["releases/0-10-0", "releases/0-9-0"],
    },
    {
      reason: "undated pages and other sections are left out",
      pages: [
        release("releases"),
        release("releases/0-1-0", "2026-11-10"),
        release("product/case", "2026-11-11"),
      ],
      expected: ["releases/0-1-0"],
    },
  ])("$reason", ({ pages, expected }) => {
    expect(sortReleasesNewestFirst(pages).map(({ id }) => id)).toEqual(expected)
  })
})

describe("reading a release page", () => {
  it("turns the page's address into its version", () => {
    expect(toVersion("releases/0-8-0")).toBe("0.8.0")
  })

  it.each([
    { reason: "em dash", title: "0.8.0 — Award agent bonuses" },
    { reason: "hyphen", title: "0.8.0 - Award agent bonuses" },
    { reason: "no version prefix", title: "Award agent bonuses" },
  ])("takes the headline from a title with $reason", ({ title }) => {
    expect(toHeadline(title)).toBe("Award agent bonuses")
  })

  it("writes the publish date in British English, in UTC", () => {
    expect(formatReleaseDate(new Date("2026-11-30T00:00:00Z"))).toBe(
      "30 November 2026",
    )
  })
})
