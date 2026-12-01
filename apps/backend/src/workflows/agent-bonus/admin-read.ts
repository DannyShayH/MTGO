import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import type { MedusaContainer } from "@medusajs/framework/types"
import { MathBN, MedusaError } from "@medusajs/framework/utils"
import { AGENT_BONUS_MODULE } from "../../modules/agent-bonus"
import type AgentBonusModuleService from "../../modules/agent-bonus/service"
import type { BonusEvidenceWarning } from "../../modules/agent-bonus/service"
import { DELIVERY_MODULE } from "../../modules/delivery"
import type DeliveryModuleService from "../../modules/delivery/service"
import { RESTAURANT_FINANCE_MODULE } from "../../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../../modules/restaurant-finance/service"
import { exactAmount } from "../restaurant-finance/calculation"
import {
  copenhagenMonthOf,
  FINANCE_TIMEZONE,
  isCalendarMonth,
} from "../shared/copenhagen-time"
import { calculateBonusAwards, monthsFrom } from "./calculation"
import { readBonusEvidenceWarning } from "./evidence-warning"
import { readProvisionalBonusMonthFacts } from "./month-facts"
import {
  monthNeighbours,
  pageAgents,
  pageMonths,
  type AgentTableQuery,
  type MonthTableQuery,
} from "./admin-table"

/**
 * One Bonus month as operators inspect it (spec #53 §6): its status and the
 * funding evidence, stored when finalized and calculated when read while
 * provisional. Amounts are exact decimal strings in DKK.
 */
export type AdminBonusMonth = {
  month: string
  status: "provisional" | "finalized"
  /** The finalization's cut-off; none while provisional. */
  cut_off_at: string | null
  /** When finalization actually committed, so a late run is visible. */
  finalized_at: string | null
  /** When provisional figures were calculated; none once finalized. */
  calculated_at: string | null
  commission: string
  reversals: string
  compensation: string
  carried_loss_in: string
  balance: string
  pool: string | null
  all_points: string
  total_awarded: string
  retained_remainder: string
  carried_loss_out: string
  evidence_warning: BonusEvidenceWarning | null
}

/** One agent's figures for a month: the award, or the estimate while provisional. */
export type AdminBonusAgent = {
  agent: { id: string; name: string | null }
  delivery_count: number
  points: string
  /** None while provisional without a pool; a finalized award is never none. */
  amount: string | null
}

/** An agent's figures before their name is added. */
type AgentFigures = Omit<AdminBonusAgent, "agent"> & { agent_id: string }

/** Where and in which currency every figure applies. */
const MONEY_CONTEXT = { timezone: FINANCE_TIMEZONE, currency_code: "dkk" }

/** A page of months, newest first unless sorted or filtered otherwise. */
type MonthsPage = MonthTableQuery

type StoredMonth = Awaited<
  ReturnType<AgentBonusModuleService["listBonusMonths"]>
>[number]

/** A stored month's evidence exactly as finalization recorded it. */
function finalizedMonth(record: StoredMonth): AdminBonusMonth {
  const amount = (field: string) => exactAmount(record, field)
  return {
    month: record.month,
    status: "finalized",
    cut_off_at: new Date(record.cut_off_at).toISOString(),
    finalized_at: new Date(record.finalized_at).toISOString(),
    calculated_at: null,
    commission: amount("commission"),
    reversals: amount("reversals"),
    compensation: amount("compensation"),
    carried_loss_in: amount("carried_loss_in"),
    balance: amount("balance"),
    pool: record.pool === null ? null : amount("pool"),
    all_points: amount("all_points"),
    total_awarded: amount("total_awarded"),
    retained_remainder: amount("retained_remainder"),
    carried_loss_out: amount("carried_loss_out"),
    evidence_warning: (record.evidence_warning ??
      null) as BonusEvidenceWarning | null,
  }
}

/**
 * A month not yet finalized, calculated now from current facts and never
 * stored. It reads through `month-facts.ts` and shares the pool with
 * `calculateBonusAwards`, as finalization does, and each agent's amount is
 * the agent's own estimate (#237): once the previous month is finalized its
 * Carried loss out and the facts recorded since its cut-off count here.
 */
async function provisionalMonth(
  container: MedusaContainer,
  month: string,
  now: Date,
) {
  const { deliveries, funding } = await readProvisionalBonusMonthFacts(
    container,
    month,
  )
  const sharing = calculateBonusAwards(
    funding.pool,
    deliveries.flatMap(({ delivery, calculation }) =>
      calculation && delivery.assigned_agent_id
        ? {
            agent_id: delivery.assigned_agent_id,
            points: calculation.points,
            fully_refunded: false,
          }
        : [],
    ),
  )
  const evidenceWarning = await readBonusEvidenceWarning(
    container,
    month,
    now,
    deliveries.map(({ delivery }) => delivery.order_id),
  )
  const summary: AdminBonusMonth = {
    month,
    status: "provisional",
    cut_off_at: null,
    finalized_at: null,
    calculated_at: now.toISOString(),
    commission: funding.commission,
    reversals: funding.reversals,
    compensation: funding.compensation,
    carried_loss_in: funding.carried_loss_in,
    balance: funding.balance,
    pool: funding.pool,
    all_points: sharing.all_points,
    total_awarded: sharing.total_awarded,
    retained_remainder: sharing.retained_remainder,
    carried_loss_out: funding.carried_loss_out,
    evidence_warning: evidenceWarning,
  }
  return {
    summary,
    agents: sharing.awards.map(
      ({ agent_id, delivery_count, points, amount }) => ({
        agent_id,
        delivery_count,
        points,
        // Without a pool there is no estimate, as the agent's page says.
        amount: funding.pool === null ? null : amount,
      }),
    ),
  }
}

/**
 * The months not yet finalized, newest first: from the month after the
 * latest finalized one, or else from the first bonus month (the earliest
 * month with a #52 journal fact), up to the current Copenhagen month, which
 * is always shown. A month waiting for its 8th, or for a missed run, is
 * among them.
 */
export async function provisionalMonths(container: MedusaContainer, now: Date) {
  const current = copenhagenMonthOf(now)
  const [[latest], [earliest]] = await Promise.all([
    container
      .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
      .listBonusMonths(
        {},
        { select: ["month"], order: { month: "DESC" }, take: 1 },
      ),
    container
      .resolve<RestaurantFinanceModuleService>(RESTAURANT_FINANCE_MODULE)
      .listFinanceJournalEntries(
        {},
        {
          select: ["original_month"],
          order: { original_month: "ASC" },
          take: 1,
        },
      ),
  ])
  if (latest)
    // The month after the latest finalized one, if it is not in the future.
    return monthsFrom(latest.month, current).slice(1).reverse()
  const first =
    earliest && earliest.original_month < current
      ? earliest.original_month
      : current
  return monthsFrom(first, current).reverse()
}

/** A month and the page of its agents to show (#289). */
type MonthAgentsQuery = AgentTableQuery & { month: string }

const agentNames = async (container: MedusaContainer, ids: string[]) => {
  if (!ids.length) return new Map<string, string>()
  const agents = await container
    .resolve<DeliveryModuleService>(DELIVERY_MODULE)
    .listDeliveryAgents({ id: ids }, { select: ["id", "name"], take: null })
  return new Map(agents.map(({ id, name }) => [id, name]))
}

/**
 * Every Bonus month, filtered and sorted (#289). Provisional months are
 * calculated (normally one or two) and the finalized ones read in full: a
 * row a month, so a few hundred at most.
 */
async function sortedMonthsPage(
  container: MedusaContainer,
  now: Date,
  query: MonthsPage,
) {
  const [provisional, stored] = await Promise.all([
    provisionalMonths(container, now).then((months) =>
      Promise.all(
        months.map(
          async (month) =>
            (await provisionalMonth(container, month, now)).summary,
        ),
      ),
    ),
    container
      .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
      .listBonusMonths({}, { order: { month: "DESC" }, take: null }),
  ])
  return pageMonths([...provisional, ...stored.map(finalizedMonth)], query)
}

const listAdminAgentBonusesStep = createStep(
  "list-admin-agent-bonuses",
  async (input: MonthsPage, { container }) => {
    const now = new Date()
    if (input.order !== "-month" || input.status?.length) {
      const { months, count } = await sortedMonthsPage(container, now, input)
      return new StepResponse({
        ...MONEY_CONTEXT,
        months,
        count,
        limit: input.limit,
        offset: input.offset,
      })
    }
    // Newest first and unfiltered: only the months on the page are read.
    const provisional = await provisionalMonths(container, now)
    const shown = provisional.slice(input.offset, input.offset + input.limit)
    // Finalized months fill the rest of the page. With none left to show,
    // one id still gives their count without loading them all.
    const storedShown = input.limit - shown.length
    const [summaries, [stored, storedCount]] = await Promise.all([
      Promise.all(
        shown.map(
          async (month) =>
            (await provisionalMonth(container, month, now)).summary,
        ),
      ),
      container
        .resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
        .listAndCountBonusMonths(
          {},
          {
            order: { month: "DESC" },
            skip: Math.max(0, input.offset - provisional.length),
            take: Math.max(1, storedShown),
            ...(storedShown ? {} : { select: ["id"] }),
          },
        ),
    ])
    return new StepResponse({
      ...MONEY_CONTEXT,
      months: [
        ...summaries,
        ...stored.slice(0, storedShown).map(finalizedMonth),
      ],
      count: provisional.length + storedCount,
      limit: input.limit,
      offset: input.offset,
    })
  },
)

/** Every Bonus month, newest first unless sorted, with its status and funding evidence (#241, #289). */
export const listAdminAgentBonusesWorkflow = createWorkflow(
  "list-admin-agent-bonuses",
  function (input: MonthsPage) {
    return new WorkflowResponse(listAdminAgentBonusesStep(input))
  },
)

const retrieveAdminAgentBonusStep = createStep(
  "retrieve-admin-agent-bonus",
  async (input: MonthAgentsQuery, { container }) => {
    if (!isCalendarMonth(input.month))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The month must be a calendar month, YYYY-MM",
        "agent_bonus_month_invalid",
      )
    const bonus = container.resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
    const [record] = await bonus.listBonusMonths(
      { month: input.month },
      { take: 1 },
    )
    let month: AdminBonusMonth
    let rows: AgentFigures[]
    const now = new Date()
    const openMonths = await provisionalMonths(container, now)
    if (record) {
      month = finalizedMonth(record)
      rows = (await bonus.listBonusAwards({ month: input.month })).map(
        (award) => ({
          agent_id: award.agent_id,
          delivery_count: award.delivery_count,
          points: exactAmount(award, "points"),
          amount: exactAmount(award, "amount"),
        }),
      )
    } else {
      if (!openMonths.includes(input.month))
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          `There is no Bonus month ${input.month}`,
          "agent_bonus_month_not_found",
        )
      const provisional = await provisionalMonth(container, input.month, now)
      month = provisional.summary
      rows = provisional.agents
    }
    const names = await agentNames(
      container,
      rows.map(({ agent_id }) => agent_id),
    )
    // Most points first; equal points by name, so the order is stable.
    const agents: AdminBonusAgent[] = rows
      .map(({ agent_id, ...figures }) => ({
        agent: { id: agent_id, name: names.get(agent_id) ?? null },
        ...figures,
      }))
      .sort(
        (a, b) =>
          MathBN.convert(b.points).comparedTo(MathBN.convert(a.points)) ||
          (a.agent.name ?? "").localeCompare(b.agent.name ?? "") ||
          a.agent.id.localeCompare(b.agent.id),
      )
    // Months run without a gap from the first stored one, or else from the
    // oldest provisional one, to the current month.
    const [earliest] = await bonus.listBonusMonths(
      {},
      { select: ["month"], order: { month: "ASC" }, take: 1 },
    )
    const first = earliest?.month ?? openMonths[openMonths.length - 1]
    return new StepResponse({
      ...MONEY_CONTEXT,
      month,
      ...pageAgents(agents, input),
      limit: input.limit,
      offset: input.offset,
      ...monthNeighbours(input.month, first, copenhagenMonthOf(now)),
    })
  },
)

/**
 * One Bonus month's evidence, a page of its agents' deliveries, points and
 * amount, and the months before and after it (#241, #289).
 */
export const retrieveAdminAgentBonusWorkflow = createWorkflow(
  "retrieve-admin-agent-bonus",
  function (input: MonthAgentsQuery) {
    return new WorkflowResponse(retrieveAdminAgentBonusStep(input))
  },
)
