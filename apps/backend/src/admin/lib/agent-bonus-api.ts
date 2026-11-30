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

export type AgentBonusDetail = MoneyContext & {
  month: AgentBonusMonth
  agents: {
    agent: { id: string; name: string | null }
    delivery_count: number
    points: string
    /** The award once finalized; the estimate, or none without a pool, before. */
    amount: string | null
  }[]
}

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
