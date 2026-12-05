/** A docs page as the release components read it */
type ReleasePage = {
  id: string
  data: { releaseDate?: Date }
}

/**
 * Sorts the release pages newest first. Only pages with a releaseDate count,
 * so the Releases overview is left out. Two releases on the same day are
 * ordered by version, comparing numbers as numbers (0.10.0 before 0.9.0).
 */
export function sortReleasesNewestFirst<T extends ReleasePage>(pages: T[]) {
  return pages
    .filter((page) => page.id.startsWith("releases/") && page.data.releaseDate)
    .sort(
      (a, b) =>
        b.data.releaseDate!.getTime() - a.data.releaseDate!.getTime() ||
        b.id.localeCompare(a.id, "en", { numeric: true }),
    )
}

/** "releases/0-8-0", the page's address, is version "0.8.0" */
export function toVersion(id: string) {
  return id.replace("releases/", "").replaceAll("-", ".")
}

/** "0.8.0 — Award agent bonuses" is headline "Award agent bonuses" */
export function toHeadline(title: string) {
  return title.replace(/^[\d.]+\s*[—-]\s*/, "")
}

const releaseDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
})

/** A release's publish date as "30 November 2026" */
export function formatReleaseDate(date: Date) {
  return releaseDateFormat.format(date)
}
