import { MathBN } from "@medusajs/framework/utils"
import { copenhagenDateOf } from "../shared/copenhagen-time"
import { nextMonth, previousMonth } from "./calculation"

/**
 * Search, filters, sorting and paging for the Admin's Agent bonuses tables
 * (#289). The month's figures are calculated in full anyway (a provisional
 * month is never stored), so the tables are cut here, on the server, and
 * only one page leaves the API.
 */

/** One agent's figures for a month, as the Admin's month read returns them. */
export type AgentRow = {
  agent: { id: string; name: string | null }
  delivery_count: number
  points: string
  /** None while provisional without a pool. */
  amount: string | null
}

export const AGENT_ORDERS = [
  "name",
  "delivery_count",
  "points",
  "amount",
] as const
type AgentOrder = (typeof AGENT_ORDERS)[number]

export type AgentTableQuery = {
  /** A column, descending with a leading `-`. */
  order: AgentOrder | `-${AgentOrder}`
  q?: string
  /** "amount": earned more than DKK 0.00; "none": DKK 0.00 or no pool. */
  earned?: "amount" | "none"
  min_deliveries?: number
  limit: number
  offset: number
}

const compareDecimals = (a: string, b: string) =>
  MathBN.convert(a).comparedTo(MathBN.convert(b)) ?? 0

const hasAmount = (row: AgentRow) =>
  row.amount !== null && MathBN.gt(row.amount, 0)

/** Names A to Z; an agent without a name after them all, by ID. */
const compareNames = (a: AgentRow, b: AgentRow) => {
  if (a.agent.name === null || b.agent.name === null)
    return (
      Number(a.agent.name === null) - Number(b.agent.name === null) ||
      a.agent.id.localeCompare(b.agent.id)
    )
  return a.agent.name.localeCompare(b.agent.name, "en", {
    sensitivity: "base",
  })
}

/** The month read's own order: most points first, then by name. */
const byDefault = (a: AgentRow, b: AgentRow) =>
  compareDecimals(b.points, a.points) ||
  compareNames(a, b) ||
  a.agent.id.localeCompare(b.agent.id)

const COMPARE: Record<AgentOrder, (a: AgentRow, b: AgentRow) => number> = {
  name: compareNames,
  delivery_count: (a, b) => a.delivery_count - b.delivery_count,
  points: (a, b) => compareDecimals(a.points, b.points),
  amount: (a, b) => compareDecimals(a.amount ?? "0", b.amount ?? "0"),
}

/** A validated `order`: its column and direction (1 ascending, -1 descending). */
const parseOrder = <Column extends string>(order: Column | `-${Column}`) => {
  const isDescending = order.startsWith("-")
  const column = (isDescending ? order.slice(1) : order) as Column
  return { column, direction: isDescending ? -1 : 1 }
}

/** The month's agents searched, filtered, sorted and paged, with the count. */
export function pageAgents<Row extends AgentRow>(
  rows: Row[],
  query: AgentTableQuery,
) {
  const search = query.q?.trim().toLowerCase()
  const shown = rows.filter(
    (row) =>
      (!search ||
        (row.agent.name ?? row.agent.id).toLowerCase().includes(search)) &&
      (!query.earned || hasAmount(row) === (query.earned === "amount")) &&
      row.delivery_count >= (query.min_deliveries ?? 0),
  )
  const { column, direction } = parseOrder(query.order)
  const sorted = [...shown].sort((a, b) => {
    // An estimate without a pool has nothing to compare: always last.
    if (column === "amount" && (a.amount === null) !== (b.amount === null))
      return a.amount === null ? 1 : -1
    // Agents without a name stay after the names in both directions.
    if (
      column === "name" &&
      (a.agent.name === null) !== (b.agent.name === null)
    )
      return a.agent.name === null ? 1 : -1
    return direction * COMPARE[column](a, b) || byDefault(a, b)
  })
  return {
    agents: sorted.slice(query.offset, query.offset + query.limit),
    count: sorted.length,
  }
}

/** The figures of a Bonus month that its table filters and sorts by. */
export type MonthRow = {
  month: string
  status: "provisional" | "finalized"
  finalized_at: string | null
  pool: string | null
  total_awarded: string
  evidence_warning: unknown
}

export const MONTH_ORDERS = ["month", "pool", "total_awarded"] as const
type MonthOrder = (typeof MONTH_ORDERS)[number]

export const MONTH_STATUSES = [
  "provisional",
  "finalized",
  "finalized_late",
  "evidence_warning",
] as const
type MonthStatus = (typeof MONTH_STATUSES)[number]

export type MonthTableQuery = {
  order: MonthOrder | `-${MonthOrder}`
  /** Any of these; none means every month. */
  status?: MonthStatus[]
  limit: number
  offset: number
}

/**
 * Whether a month was finalized after its due day, the 8th of the following
 * month in Copenhagen, so a missed run is visible.
 */
export function isFinalizedLate({
  month,
  finalized_at,
}: Pick<MonthRow, "month" | "finalized_at">) {
  if (!finalized_at) return false
  return copenhagenDateOf(finalized_at) > `${nextMonth(month)}-08`
}

const MATCHES: Record<MonthStatus, (row: MonthRow) => boolean> = {
  provisional: (row) => row.status === "provisional",
  finalized: (row) => row.status === "finalized",
  finalized_late: isFinalizedLate,
  evidence_warning: (row) => !!row.evidence_warning,
}

const COMPARE_MONTHS: Record<MonthOrder, (a: MonthRow, b: MonthRow) => number> =
  {
    month: (a, b) => a.month.localeCompare(b.month),
    pool: (a, b) => compareDecimals(a.pool ?? "0", b.pool ?? "0"),
    total_awarded: (a, b) => compareDecimals(a.total_awarded, b.total_awarded),
  }

/** The months filtered by status, sorted and paged, with the count. */
export function pageMonths<Row extends MonthRow>(
  rows: Row[],
  query: MonthTableQuery,
) {
  const statuses = query.status ?? []
  const shown = statuses.length
    ? rows.filter((row) => statuses.some((status) => MATCHES[status](row)))
    : rows
  const { column, direction } = parseOrder(query.order)
  const sorted = [...shown].sort((a, b) => {
    // A month without a pool has no pool to compare: always last.
    if (column === "pool" && (a.pool === null) !== (b.pool === null))
      return a.pool === null ? 1 : -1
    return (
      direction * COMPARE_MONTHS[column](a, b) ||
      // Newest first among equals.
      b.month.localeCompare(a.month)
    )
  })
  return {
    months: sorted.slice(query.offset, query.offset + query.limit),
    count: sorted.length,
  }
}

/**
 * The months before and after `month` among the Bonus months, which run
 * without a gap from the first one to the current Copenhagen month: each
 * month is finalized oldest first, and the rest are provisional.
 */
export function monthNeighbours(month: string, first: string, current: string) {
  return {
    previous_month: month > first ? previousMonth(month) : null,
    next_month: month < current ? nextMonth(month) : null,
  }
}
