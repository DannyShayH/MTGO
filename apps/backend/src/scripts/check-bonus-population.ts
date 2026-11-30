/**
 * Times the Delivery agent Bonus page and the Admin Agent bonuses page on
 * the statement verification population (#243; spec #53 user story 43 and
 * testing decisions), and one finalization run. Run from apps/backend after
 * `seed-statement-population.ts`, with the backend running
 * (MEDUSA_BACKEND_URL, default http://localhost:9000) and started with
 * MTOGO_FF_AGENT_BONUS=true:
 *
 *   npx medusa exec ./src/scripts/check-bonus-population.ts
 *
 * 1. Workload: per month from the first #52 journal month to the current
 *    one, the delivered Orders, journal entries and Feedback the reads
 *    calculate across, and the population's agents.
 * 2. Reads: twenty simultaneous journeys in DEMO_BONUS_POPULATION_ROUNDS
 *    rounds (5) after one unmeasured warm-up journey. A journey opens the
 *    agent Bonus page as one of the population's agents (`/me`, `/bonus`)
 *    and the Admin page as the population operator (month list, the current
 *    month and the previous month). Measured before finalization when a due
 *    month is not finalized yet, and always after it.
 * 3. Finalization: runs the daily job's workflow once with the current time,
 *    as the scheduler does, and reports each month's duration in the latest
 *    run from its stored cut-off and finalization times. It fails when a due
 *    month is still not finalized after that one run.
 *
 * It prints one JSON report on stdout.
 *
 * Finalization is permanent: run this only on a database whose due months
 * the daily job would finalize anyway, such as a disposable `medusa_ci_*`
 * database or staging. Requests are signed with short-lived tokens for the
 * agents and the operator, made with the backend's JWT secret.
 */
import os from "node:os"
import type { ExecArgs, MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import {
  timeLatestFinalizationRun,
  summarizeReads,
  type TimedRead,
} from "../lib/read-timing"
import {
  POPULATION_AGENT_NAMES,
  POPULATION_OPERATOR,
  populationAgentEmail,
} from "../lib/statement-population-plan"
import { AGENT_BONUS_MODULE } from "../modules/agent-bonus"
import type AgentBonusModuleService from "../modules/agent-bonus/service"
import { DELIVERY_MODULE } from "../modules/delivery"
import type DeliveryModuleService from "../modules/delivery/service"
import { RESTAURANT_FINANCE_MODULE } from "../modules/restaurant-finance"
import type RestaurantFinanceModuleService from "../modules/restaurant-finance/service"
import {
  latestMonthDueForFinalization,
  monthsFrom,
  previousMonth,
} from "../workflows/agent-bonus/calculation"
import { finalizeAgentBonusesWorkflow } from "../workflows/agent-bonus/finalize"
import { DELIVERY_AGENT_ACTOR } from "../workflows/delivery/session"
import {
  copenhagenMonthOf,
  copenhagenMonthPeriod,
} from "../workflows/shared/copenhagen-time"

const JOURNEYS = 20
const TARGET_MS = 2000
/** The Admin page's months per page (`MONTHS_PAGE_SIZE`). */
const ADMIN_MONTHS = 12

type Timed = TimedRead & { read: string }

async function populationAgents(container: MedusaContainer) {
  const agents = await container
    .resolve<DeliveryModuleService>(DELIVERY_MODULE)
    .listDeliveryAgents(
      {
        email: POPULATION_AGENT_NAMES.map((_, index) =>
          populationAgentEmail(index),
        ),
        status: "authorized",
      },
      { select: ["id"] },
    )
  if (!agents.length)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The population has no Delivery agents; run seed-statement-population.ts first",
    )
  return agents.map(({ id }) => id)
}

/**
 * What the reads calculate across, per month from the first #52 journal
 * month to `current`: every agent's delivered Orders by handover time, the
 * journal entries of the month and the Feedback on those Orders.
 */
async function readWorkload(container: MedusaContainer, current: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const finance = container.resolve<RestaurantFinanceModuleService>(
    RESTAURANT_FINANCE_MODULE,
  )
  const [earliest] = await finance.listFinanceJournalEntries(
    {},
    { select: ["original_month"], order: { original_month: "ASC" }, take: 1 },
  )
  const months = monthsFrom(earliest?.original_month ?? current, current)
  return Promise.all(
    months.map(async (month) => {
      const period = copenhagenMonthPeriod(month)
      const [{ data: deliveries }, [, journal_entries]] = await Promise.all([
        query.graph({
          entity: "intended_delivery",
          fields: ["order_id"],
          filters: {
            terminal_outcome: "delivered",
            terminal_at: { $gte: period.starts_at, $lt: period.ends_at },
          },
        }),
        finance.listAndCountFinanceJournalEntries(
          { original_month: month },
          { select: ["id"], take: 1 },
        ),
      ])
      const { data: feedback } = deliveries.length
        ? await query.graph({
            entity: "feedback",
            fields: ["id"],
            filters: { order_id: deliveries.map(({ order_id }) => order_id) },
          })
        : { data: [] }
      return {
        month,
        delivered_orders: deliveries.length,
        journal_entries,
        feedback: feedback.length,
      }
    }),
  )
}

export default async function checkBonusPopulation({ container }: ExecArgs) {
  const base = process.env.MEDUSA_BACKEND_URL ?? "http://localhost:9000"
  const rounds = Number(process.env.DEMO_BONUS_POPULATION_ROUNDS ?? 5)
  const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  const secret = config.projectConfig.http.jwtSecret!
  const bonus = container.resolve<AgentBonusModuleService>(AGENT_BONUS_MODULE)
  const agents = await populationAgents(container)
  const [operator] = await container
    .resolve(Modules.USER)
    .listUsers({ email: POPULATION_OPERATOR.email })
  if (!operator)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The population operator is missing",
    )
  const signToken = (actor_type: string, actor_id: string) =>
    `Bearer ${generateJwtToken(
      { actor_id, actor_type, auth_identity_id: "bonus-population-check" },
      { secret, expiresIn: "1h" },
    )}`
  const admin = signToken("user", operator.id)
  const agentTokens = agents.map((id) => signToken(DELIVERY_AGENT_ACTOR, id))
  const started = new Date()
  const current = copenhagenMonthOf(started)
  const previous = previousMonth(current)
  const workload = await readWorkload(container, current)

  const runJourney = async (index: number) => {
    const timed: Timed[] = []
    const timeRead = async (
      read: string,
      path: string,
      authorization: string,
    ) => {
      const start = performance.now()
      const response = await fetch(`${base}${path}`, {
        headers: { authorization },
      })
      await response.arrayBuffer()
      timed.push({
        read,
        status: response.status,
        ms: performance.now() - start,
      })
    }
    const agent = agentTokens[index % agentTokens.length]
    await timeRead("agent: session", "/partner/delivery-agent/me", agent)
    await timeRead("agent: Bonus page", "/partner/delivery-agent/bonus", agent)
    await timeRead(
      "admin: month list",
      `/admin/agent-bonuses?limit=${ADMIN_MONTHS}&offset=0`,
      admin,
    )
    await timeRead(
      "admin: current month",
      `/admin/agent-bonuses/${current}`,
      admin,
    )
    await timeRead(
      "admin: previous month",
      `/admin/agent-bonuses/${previous}`,
      admin,
    )
    return timed
  }
  const measure = async () => {
    const warmUp = await runJourney(0)
    const refused = warmUp.find(({ status }) => status !== 200)
    if (refused)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `${refused.read} answered ${refused.status}; start the backend with MTOGO_FF_AGENT_BONUS=true`,
      )
    const timings: Timed[] = []
    for (let round = 0; round < rounds; round++)
      timings.push(
        ...(
          await Promise.all(
            Array.from({ length: JOURNEYS }, (_, index) => runJourney(index)),
          )
        ).flat(),
      )
    const stored = await bonus.listBonusMonths({}, { select: ["month"] })
    return {
      measured_at: new Date().toISOString(),
      finalized_months: stored
        .map(({ month }) => month)
        .sort((a, b) => a.localeCompare(b)),
      overall: summarizeReads(timings, TARGET_MS),
      by_read: Object.fromEntries(
        [...new Set(timings.map(({ read }) => read))].map((read) => [
          read,
          summarizeReads(
            timings.filter((timed) => timed.read === read),
            TARGET_MS,
          ),
        ]),
      ),
    }
  }

  const due = latestMonthDueForFinalization(started)
  const [latestStored] = await bonus.listBonusMonths(
    {},
    { select: ["month"], order: { month: "DESC" }, take: 1 },
  )
  const pendingBefore = !latestStored || latestStored.month < due
  const before = pendingBefore ? await measure() : null

  // One run of the daily job, as the scheduler starts it.
  const runStart = performance.now()
  const { result } = await finalizeAgentBonusesWorkflow(container).run({
    input: { now: new Date() },
  })
  const runMs = Math.round(performance.now() - runStart)
  const stored = await bonus.listBonusMonths(
    {},
    { select: ["month", "cut_off_at", "finalized_at"] },
  )
  const after = await measure()
  const missing = workload
    .map(({ month }) => month)
    .filter(
      (month) =>
        month <= due && !stored.some((record) => record.month === month),
    )

  const report = {
    workload: {
      months: workload,
      delivery_agents: agents.length,
      journeys: `${JOURNEYS} simultaneous journeys x ${rounds} rounds, 5 reads each (agent: session and Bonus page, as one of ${agents.length} agents in turn; operator: month list of ${ADMIN_MONTHS}, ${current} and ${previous}), after one unmeasured warm-up journey`,
    },
    target: "95% of reads within 2000 ms",
    reads_before_finalization: before,
    finalization: {
      run_ms: runMs,
      outcomes: result.finalized.map(({ month, outcome }) => ({
        month,
        outcome,
      })),
      latest_run: timeLatestFinalizationRun(stored),
      due_through: due,
      complete: missing.length === 0,
    },
    reads_after_finalization: after,
    environment: {
      started_at: started.toISOString(),
      backend: base,
      node: process.version,
      platform: `${os.type()} ${os.release()}`,
      cpus: `${os.cpus().length} x ${os.cpus()[0]?.model ?? "unknown"}`,
      memory_gb: Math.round(os.totalmem() / 2 ** 30),
      node_env: process.env.NODE_ENV,
    },
  }
  // A report for the person running it, not an application log record
  // (coding standard 7.3), so it goes to stdout as it is.
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (missing.length)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `One finalization run left ${missing.join(", ")} unfinalized`,
    )
}
