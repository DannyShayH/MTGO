import type { TableView } from "./agent-bonus-table"

/**
 * The Feedback Restaurants and Delivery agents tables, sorted, searched,
 * filtered and paged in the browser (#290). `GET /admin/feedback/statistics`
 * returns every row of the period in one read, so no table change waits for
 * the server, as in the Agent bonuses agents table (`agent-bonus-table.ts`).
 */

/** A Restaurant's or Delivery agent's ratings and delivered Orders in a period. */
export type FeedbackSubject = {
  id: string
  name: string
  is_active: boolean
  average: number | null
  count: number
  distribution: Record<string, number>
  delivered_orders: number
}

/** One collator for every comparison: far cheaper than `localeCompare` per call. */
const collator = new Intl.Collator("en", { sensitivity: "base" })

const compareNames = (a: FeedbackSubject, b: FeedbackSubject) =>
  collator.compare(a.name, b.name) || (a.id < b.id ? -1 : Number(a.id > b.id))

/** Equal on the sorted column: more Ratings first, then by name, in both directions. */
const tieBreak = (a: FeedbackSubject, b: FeedbackSubject) =>
  b.count - a.count || compareNames(a, b)

type Compare = (a: FeedbackSubject, b: FeedbackSubject) => number

/** The sortable columns, ascending. */
const COMPARE: Record<string, Compare> = {
  average: (a, b) => (a.average ?? 0) - (b.average ?? 0),
  count: (a, b) => a.count - b.count,
  delivered_orders: (a, b) => a.delivered_orders - b.delivered_orders,
  name: compareNames,
}

/** The default order: the highest Average first. */
export const DEFAULT_FEEDBACK_SORTING = { id: "average", desc: true }

/** Which rows a filter value keeps. */
const MATCHES: Record<
  string,
  Record<string, (row: FeedbackSubject) => boolean>
> = {
  average: {
    rated: (row) => row.average !== null,
    unrated: (row) => row.average === null,
  },
  is_active: {
    active: (row) => row.is_active,
    inactive: (row) => !row.is_active,
  },
}

/** The page of rows a Feedback table shows, and how many match in all. */
export function viewSubjects(rows: FeedbackSubject[], view: TableView) {
  const search = view.search.trim().toLowerCase()
  const minimum = Number(view.filtering.count ?? 0)
  const rated = MATCHES.average[view.filtering.average as string]
  const status = MATCHES.is_active[view.filtering.is_active as string]
  const shown = rows.filter(
    (row) =>
      row.count >= minimum &&
      (!rated || rated(row)) &&
      (!status || status(row)) &&
      (!search || row.name.toLowerCase().includes(search)),
  )
  const { id, desc } = view.sorting
  // An unknown column falls back to the default, Average.
  const column = id in COMPARE ? id : "average"
  const compare = COMPARE[column]
  // `filter` made a new array, so sorting it in place leaves `rows` alone.
  shown.sort((a, b) => {
    // No ratings has no Average to compare: last in both directions.
    if (column === "average" && (a.average === null) !== (b.average === null))
      return a.average === null ? 1 : -1
    return (desc ? -1 : 1) * compare(a, b) || tieBreak(a, b)
  })
  const { pageIndex, pageSize } = view.pagination
  return {
    rows: shown.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    count: shown.length,
  }
}
