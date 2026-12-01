import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import {
  isFinalizedLate,
  type AgentBonusAgent,
  type AgentBonusMonth,
} from "./agent-bonus-api"

/**
 * The agents table, searched, sorted, filtered and paged in the browser
 * (#289). A provisional month is calculated on every read and never kept
 * (#243), so asking the server again for each sort took as long as loading
 * the month. The page loads a month's agents once and arranges them here,
 * by the same rules as `GET /admin/agent-bonuses/:month`'s own `q`,
 * `order`, `earned` and `min_deliveries` (`workflows/agent-bonus/
 * admin-table.ts`), which the Admin bundle cannot import.
 */

/** A fraction's digits without trailing zeros, which change nothing. */
const trimTrailingZeros = (digits: string) => {
  let end = digits.length
  while (end > 0 && digits[end - 1] === "0") end -= 1
  return digits.slice(0, end)
}

/** Splits an exact decimal string into its sign, integer and fraction digits. */
const parts = (value: string) => {
  const isNegative = value.startsWith("-")
  const [whole, fraction = ""] = value.replace(/^[-+]/, "").split(".")
  return {
    isNegative,
    whole: whole.replace(/^0+(?=\d)/, ""),
    fraction: trimTrailingZeros(fraction),
  }
}

/** Compares two non-negative digit strings, integer and fraction apart. */
const compareMagnitudes = (
  a: ReturnType<typeof parts>,
  b: ReturnType<typeof parts>,
) => {
  if (a.whole.length !== b.whole.length) return a.whole.length - b.whole.length
  if (a.whole !== b.whole) return a.whole < b.whole ? -1 : 1
  const width = Math.max(a.fraction.length, b.fraction.length)
  const fractionA = a.fraction.padEnd(width, "0")
  const fractionB = b.fraction.padEnd(width, "0")
  if (fractionA === fractionB) return 0
  return fractionA < fractionB ? -1 : 1
}

/**
 * Orders two exact decimal strings (points, DKK) without turning them into
 * floats: negative below zero, below positive.
 */
export function compareDecimals(a: string, b: string) {
  const left = parts(a)
  const right = parts(b)
  const isZero = (value: typeof left) =>
    /^0*$/.test(value.whole) && value.fraction === ""
  const signOf = (value: typeof left) => {
    if (isZero(value)) return 0
    return value.isNegative ? -1 : 1
  }
  if (signOf(left) !== signOf(right)) return signOf(left) - signOf(right)
  const magnitude = compareMagnitudes(left, right)
  return signOf(left) < 0 ? -magnitude : magnitude
}

const hasAmount = (row: AgentBonusAgent) =>
  row.amount !== null && compareDecimals(row.amount, "0") > 0

/** Names A to Z; an agent without a name after them all, by ID. */
const compareNames = (a: AgentBonusAgent, b: AgentBonusAgent) =>
  (a.agent.name ?? "").localeCompare(b.agent.name ?? "", "en", {
    sensitivity: "base",
  }) || a.agent.id.localeCompare(b.agent.id)

/** The month read's own order: most points first, then by name. */
const byDefault = (a: AgentBonusAgent, b: AgentBonusAgent) =>
  compareDecimals(b.points, a.points) || compareNames(a, b)

const COMPARE: Record<
  string,
  (a: AgentBonusAgent, b: AgentBonusAgent) => number
> = {
  name: compareNames,
  delivery_count: (a, b) => a.delivery_count - b.delivery_count,
  points: (a, b) => compareDecimals(a.points, b.points),
  amount: (a, b) => compareDecimals(a.amount ?? "0", b.amount ?? "0"),
}

/** A value with nothing to compare (no name, no pool), last in both directions. */
const missingOf: Record<string, (row: AgentBonusAgent) => boolean> = {
  name: (row) => row.agent.name === null,
  amount: (row) => row.amount === null,
}

/** What a table shows: its sorting, search, filters and page. */
export type TableView = {
  sorting: DataTableSortingState
  search: string
  filtering: DataTableFilteringState
  pagination: DataTablePaginationState
}

/** The page of agents the table shows, and how many match in all. */
export function viewAgents(rows: AgentBonusAgent[], view: TableView) {
  const search = view.search.trim().toLowerCase()
  const earned = view.filtering.amount as string | undefined
  const minimum = Number(view.filtering.delivery_count ?? 0)
  const shown = rows.filter(
    (row) =>
      (!search ||
        (row.agent.name ?? row.agent.id).toLowerCase().includes(search)) &&
      (!earned || hasAmount(row) === (earned === "amount")) &&
      row.delivery_count >= minimum,
  )
  const { id, desc } = view.sorting
  const compare = COMPARE[id] ?? COMPARE.points
  const isMissing = missingOf[id]
  const sorted = [...shown].sort((a, b) => {
    if (isMissing && isMissing(a) !== isMissing(b)) return isMissing(a) ? 1 : -1
    return (desc ? -1 : 1) * compare(a, b) || byDefault(a, b)
  })
  const { pageIndex, pageSize } = view.pagination
  return {
    agents: sorted.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    count: sorted.length,
  }
}

const MONTH_MATCHES: Record<string, (month: AgentBonusMonth) => boolean> = {
  provisional: (month) => month.status === "provisional",
  finalized: (month) => month.status === "finalized",
  finalized_late: isFinalizedLate,
  evidence_warning: (month) => !!month.evidence_warning,
}

const COMPARE_MONTHS: Record<
  string,
  (a: AgentBonusMonth, b: AgentBonusMonth) => number
> = {
  month: (a, b) => a.month.localeCompare(b.month),
  pool: (a, b) => compareDecimals(a.pool ?? "0", b.pool ?? "0"),
  total_awarded: (a, b) => compareDecimals(a.total_awarded, b.total_awarded),
}

/**
 * The months table, filtered by any of the statuses, sorted and paged in
 * the browser by the same rules as `GET /admin/agent-bonuses`' own `status`
 * and `order`: every month is read once, so the table never waits for the
 * open months' calculation again.
 */
export function viewMonths(months: AgentBonusMonth[], view: TableView) {
  const statuses = (view.filtering.status as string[] | undefined) ?? []
  const shown = statuses.length
    ? months.filter((month) =>
        statuses.some((status) => MONTH_MATCHES[status]?.(month)),
      )
    : months
  const { id, desc } = view.sorting
  const compare = COMPARE_MONTHS[id] ?? COMPARE_MONTHS.month
  const sorted = [...shown].sort((a, b) => {
    // A month without a pool has no pool to compare: always last.
    if (id === "pool" && (a.pool === null) !== (b.pool === null))
      return a.pool === null ? 1 : -1
    return (desc ? -1 : 1) * compare(a, b) || b.month.localeCompare(a.month)
  })
  const { pageIndex, pageSize } = view.pagination
  return {
    months: sorted.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    count: sorted.length,
  }
}
