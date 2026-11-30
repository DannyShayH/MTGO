/** The part of the browser's Navigation API this needs. */
export type NavigationHistory = {
  currentEntry: { index: number } | null
  entries: () => { url: string | null }[]
}

/**
 * Whether the page before this one in the tab's history is `href` itself, so
 * going back returns there. Without the Navigation API the answer is no.
 */
export function previousEntryIs(
  href: string,
  navigation: NavigationHistory | undefined,
  origin: string,
) {
  const current = navigation?.currentEntry
  if (!navigation || !current || current.index < 1) return false
  const previous = navigation.entries()[current.index - 1]
  return previous?.url === new URL(href, origin).href
}
