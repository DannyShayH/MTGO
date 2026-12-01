/**
 * Agent bonuses (#241), as the Admin consumes `GET /admin/agent-bonuses` and
 * `GET /admin/agent-bonuses/:month`. Amounts are exact decimal strings in
 * DKK, as stored or calculated; never divide them by 100.
 */

export type BonusEvidenceWarning = {
  problems: { code: string; count: number }[]
}

export type AgentBonusMonth = {
  month: string
  status: "provisional" | "finalized"
  cut_off_at: string | null
  finalized_at: string | null
  calculated_at: string | null
  commission: string
  reversals: string
  compensation: string
  carried_loss_in: string
  balance: string
  /** None when the balance is zero or negative. */
  pool: string | null
  all_points: string
  total_awarded: string
  retained_remainder: string
  carried_loss_out: string
  evidence_warning: BonusEvidenceWarning | null
}

/** Where and in which currency every figure applies. */
type MoneyContext = { timezone: string; currency_code: string }

export type AgentBonusMonths = MoneyContext & {
  months: AgentBonusMonth[]
  count: number
  limit: number
  offset: number
}

export type AgentBonusAgent = {
  agent: { id: string; name: string | null }
  delivery_count: number
  points: string
  /** The award once finalized; the estimate, or none without a pool, before. */
  amount: string | null
}

/** One month and a page of its agents (#289): searched, filtered, sorted. */
export type AgentBonusDetail = MoneyContext & {
  month: AgentBonusMonth
  agents: AgentBonusAgent[]
  /** The agents matching the search and filters, on every page. */
  count: number
  limit: number
  offset: number
  /** The Bonus months before and after it, or none at either end. */
  previous_month: string | null
  next_month: string | null
}

/** The months table's status filter, as `GET /admin/agent-bonuses?status=`. */
export const MONTH_STATUS_LABELS = {
  provisional: "Provisional",
  finalized: "Finalized",
  finalized_late: "Finalized late",
  evidence_warning: "Evidence warning",
} as const

/** The months between two `YYYY-MM` months, `later` after `earlier`. */
const monthsBetween = (earlier: string, later: string) => {
  const [fromYear, fromMonth] = earlier.split("-").map(Number)
  const [toYear, toMonth] = later.split("-").map(Number)
  return (toYear - fromYear) * 12 + (toMonth - fromMonth)
}

/**
 * The page of the newest-first months table that holds `month`. Bonus
 * months run without a gap up to the newest, so a month's place is its
 * distance from the newest one.
 */
export const pageOfMonth = (newest: string, month: string, pageSize: number) =>
  Math.floor(Math.max(0, monthsBetween(month, newest)) / pageSize)

export const MONTHS_PAGE_SIZE = 12

/** The funding evidence in the order the pool is reached, with its labels. */
export const FUNDING_COLUMNS = [
  ["commission", "Commission"],
  ["reversals", "Reversals"],
  ["compensation", "Compensation"],
  ["carried_loss_in", "Carried loss in"],
  ["balance", "Balance"],
] as const

export const SHARING_COLUMNS = [
  ["total_awarded", "Total awarded"],
  ["retained_remainder", "Retained remainder"],
  ["carried_loss_out", "Carried loss out"],
] as const

const EXACT_POINTS = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 2,
})
/** Exact points shown to two decimals; they are never rounded when stored. */
export const formatPoints = (points: string) =>
  EXACT_POINTS.format(points as unknown as number)

const COPENHAGEN_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Copenhagen",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/**
 * Whether a month was finalized after its due day, the 8th of the following
 * month in Copenhagen, so a missed run is visible.
 */
export function isFinalizedLate({ month, finalized_at }: AgentBonusMonth) {
  if (!finalized_at) return false
  const [year, number] = month.split("-").map(Number)
  const next =
    number === 12
      ? `${year + 1}-01`
      : `${year}-${String(number + 1).padStart(2, "0")}`
  return COPENHAGEN_DATE.format(new Date(finalized_at)) > `${next}-08`
}

/**
 * The month step's targets from the months already read, newest first: the
 * month before and after `month`, or none at either end. None at all when
 * the month is not among them, so the month's own read decides.
 */
export function stepTargets(months: { month: string }[], month: string) {
  const index = months.findIndex((row) => row.month === month)
  if (index === -1) return null
  return {
    previous: months[index + 1]?.month ?? null,
    next: index > 0 ? months[index - 1].month : null,
  }
}
