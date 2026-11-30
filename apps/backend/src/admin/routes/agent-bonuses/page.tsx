import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Trophy } from "@medusajs/icons"
import {
  Alert,
  Button,
  Container,
  Heading,
  StatusBadge,
  Table,
  Text,
  clx,
} from "@medusajs/ui"
import { FetchError } from "@medusajs/js-sdk"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useId, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { LoadingStatus } from "../../components/loading-status"
import { sdk } from "../../lib/restaurant-api"
import {
  formatAmount,
  formatDateTime,
  formatMonth,
  isStatementMonth,
  problemText,
} from "../../lib/statement-api"
import {
  FUNDING_COLUMNS,
  MONTHS_PAGE_SIZE,
  SHARING_COLUMNS,
  formatPoints,
  isFinalizedLate,
  type AgentBonusDetail,
  type AgentBonusMonth,
  type AgentBonusMonths,
} from "../../lib/agent-bonus-api"
import { useFeatureFlag } from "../../lib/use-feature-flag"

function Retry({
  message,
  onRetry,
}: Readonly<{ message: string; onRetry: () => void }>) {
  return (
    <Alert variant="error" className="flex flex-col gap-2">
      <Text size="small">{message}</Text>
      <div>
        <Button size="small" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      </div>
    </Alert>
  )
}

const NUMERIC_CLASSES = "text-right tabular-nums whitespace-nowrap"

/** Provisional or finalized in words, with a late finalization named. */
function MonthStatus({ month }: Readonly<{ month: AgentBonusMonth }>) {
  if (month.status === "provisional")
    return <StatusBadge color="blue">Provisional</StatusBadge>
  return (
    <span className="flex flex-wrap items-center gap-1 whitespace-nowrap">
      <StatusBadge color="green">Finalized</StatusBadge>
      {isFinalizedLate(month) && (
        <StatusBadge color="orange">Finalized late</StatusBadge>
      )}
    </span>
  )
}

/** When the figures were decided, or calculated while provisional. */
function MonthTime({ month }: Readonly<{ month: AgentBonusMonth }>) {
  if (month.finalized_at) return <>{formatDateTime(month.finalized_at)}</>
  return (
    <span className="text-ui-fg-subtle">
      Calculated{" "}
      {month.calculated_at ? formatDateTime(month.calculated_at) : "now"}
    </span>
  )
}

function Pool({ month }: Readonly<{ month: AgentBonusMonth }>) {
  return month.pool === null ? (
    <span className="text-ui-fg-subtle">No pool</span>
  ) : (
    <>{formatAmount(month.pool)}</>
  )
}

function MonthsTable({
  months,
  selected,
  onSelect,
}: Readonly<{
  months: AgentBonusMonth[]
  selected: string | null
  onSelect: (month: string) => void
}>) {
  const captionId = useId()
  return (
    <div
      className="overflow-x-auto"
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
    >
      <Table>
        <caption id={captionId} className="sr-only">
          Bonus months, newest first: status, finalization time and funding
          evidence in DKK
        </caption>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell scope="col">Month</Table.HeaderCell>
            <Table.HeaderCell scope="col">Status</Table.HeaderCell>
            <Table.HeaderCell scope="col">Finalized</Table.HeaderCell>
            {FUNDING_COLUMNS.map(([key, label]) => (
              <Table.HeaderCell
                key={key}
                scope="col"
                className={NUMERIC_CLASSES}
              >
                {label}
              </Table.HeaderCell>
            ))}
            <Table.HeaderCell scope="col" className={NUMERIC_CLASSES}>
              Pool
            </Table.HeaderCell>
            {SHARING_COLUMNS.map(([key, label]) => (
              <Table.HeaderCell
                key={key}
                scope="col"
                className={NUMERIC_CLASSES}
              >
                {label}
              </Table.HeaderCell>
            ))}
            <Table.HeaderCell scope="col">Evidence</Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {months.map((month) => {
            const isSelected = month.month === selected
            return (
              <Table.Row
                key={month.month}
                className={clx(isSelected && "bg-ui-bg-highlight")}
              >
                <Table.HeaderCell scope="row" className="font-normal">
                  <Button
                    size="small"
                    variant="transparent"
                    className="whitespace-nowrap"
                    aria-pressed={isSelected}
                    onClick={() => onSelect(month.month)}
                  >
                    {formatMonth(month.month)}
                  </Button>
                </Table.HeaderCell>
                <Table.Cell>
                  <MonthStatus month={month} />
                </Table.Cell>
                <Table.Cell className="whitespace-nowrap">
                  <MonthTime month={month} />
                </Table.Cell>
                {FUNDING_COLUMNS.map(([key]) => (
                  <Table.Cell key={key} className={NUMERIC_CLASSES}>
                    {formatAmount(month[key])}
                  </Table.Cell>
                ))}
                <Table.Cell className={clx(NUMERIC_CLASSES, "font-medium")}>
                  <Pool month={month} />
                </Table.Cell>
                {SHARING_COLUMNS.map(([key]) => (
                  <Table.Cell key={key} className={NUMERIC_CLASSES}>
                    {formatAmount(month[key])}
                  </Table.Cell>
                ))}
                <Table.Cell className="whitespace-nowrap">
                  {month.evidence_warning ? (
                    <StatusBadge color="orange">Incomplete</StatusBadge>
                  ) : (
                    <span className="text-ui-fg-subtle">Complete</span>
                  )}
                </Table.Cell>
              </Table.Row>
            )
          })}
        </Table.Body>
      </Table>
    </div>
  )
}

/** The figures that explain the pool, as a definition list. */
function Evidence({ month }: Readonly<{ month: AgentBonusMonth }>) {
  const rows: [string, ReactNode][] = [
    ...FUNDING_COLUMNS.map(
      ([key, label]) => [label, formatAmount(month[key])] as [string, string],
    ),
    ["Pool (20% of a positive balance)", <Pool key="pool" month={month} />],
    ...SHARING_COLUMNS.map(
      ([key, label]) => [label, formatAmount(month[key])] as [string, string],
    ),
  ]
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 px-6 py-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-x-4">
          <dt className="txt-compact-small text-ui-fg-subtle">{label}</dt>
          <dd className="txt-compact-small-plus tabular-nums whitespace-nowrap">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function EvidenceWarning({ month }: Readonly<{ month: AgentBonusMonth }>) {
  if (!month.evidence_warning) return null
  return (
    <div className="px-6 py-4">
      <Alert variant="warning">
        <Text size="small" weight="plus">
          {month.status === "finalized"
            ? "This month was finalized with incomplete financial evidence."
            : "The financial evidence for this month is incomplete so far."}{" "}
          Facts recorded later count in the next month not yet finalized.
        </Text>
        <ul className="mt-2 list-disc pl-5">
          {month.evidence_warning.problems.map((problem) => (
            <li key={problem.code}>
              <Text size="small">{problemText(problem)}</Text>
            </li>
          ))}
        </ul>
      </Alert>
    </div>
  )
}

function AgentsTable({ detail }: Readonly<{ detail: AgentBonusDetail }>) {
  const captionId = useId()
  const isProvisional = detail.month.status === "provisional"
  const amountLabel = isProvisional ? "Estimate" : "Award"
  if (!detail.agents.length)
    return (
      <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
        No delivered Orders earned points in {formatMonth(detail.month.month)}.
      </Text>
    )
  return (
    <div
      className="overflow-x-auto"
      role="region"
      aria-labelledby={captionId}
      tabIndex={0}
    >
      <Table>
        <caption id={captionId} className="sr-only">
          Delivery agents' deliveries, points and {amountLabel.toLowerCase()},{" "}
          {formatMonth(detail.month.month)}
        </caption>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell scope="col">Delivery agent</Table.HeaderCell>
            <Table.HeaderCell scope="col" className={NUMERIC_CLASSES}>
              Deliveries
            </Table.HeaderCell>
            <Table.HeaderCell scope="col" className={NUMERIC_CLASSES}>
              Points
            </Table.HeaderCell>
            <Table.HeaderCell scope="col" className={NUMERIC_CLASSES}>
              {amountLabel}
            </Table.HeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {detail.agents.map((row) => (
            <Table.Row key={row.agent.id}>
              <Table.HeaderCell
                scope="row"
                className="min-w-48 font-normal break-words"
              >
                {row.agent.name ?? (
                  <span className="text-ui-fg-subtle">{row.agent.id}</span>
                )}
              </Table.HeaderCell>
              <Table.Cell className={NUMERIC_CLASSES}>
                {row.delivery_count}
              </Table.Cell>
              <Table.Cell className={NUMERIC_CLASSES}>
                {formatPoints(row.points)}
              </Table.Cell>
              <Table.Cell className={clx(NUMERIC_CLASSES, "font-medium")}>
                <AgentAmount
                  amount={row.amount}
                  isApproximate={isProvisional}
                />
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table>
    </div>
  )
}

/** An award, an estimate marked as approximate, or no pool. */
function AgentAmount({
  amount,
  isApproximate,
}: Readonly<{ amount: string | null; isApproximate: boolean }>) {
  if (amount === null) return <span className="text-ui-fg-subtle">No pool</span>
  const prefix = isApproximate ? "≈ " : ""
  return <>{`${prefix}${formatAmount(amount)}`}</>
}

/** What decided the month's figures, or when they were calculated. */
function describeMonth(month: AgentBonusMonth) {
  if (month.status === "finalized" && month.finalized_at) {
    const cutOff = month.cut_off_at
      ? `, counting facts recorded before ${formatDateTime(month.cut_off_at)}`
      : ""
    return `Finalized ${formatDateTime(month.finalized_at)}${cutOff}.`
  }
  const calculated = month.calculated_at
    ? formatDateTime(month.calculated_at)
    : "now"
  return `Provisional: calculated ${calculated} from the facts so far, and finalized on the 8th of the following month. Until the month before it is finalized, that month's Carried loss and facts recorded late are not counted here, as in the agents' estimates.`
}

const isNotFound = (error: unknown) =>
  error instanceof FetchError && error.status === 404

function MonthDetail({ month }: Readonly<{ month: string }>) {
  const detail = useQuery({
    queryKey: ["admin-agent-bonus", month],
    queryFn: () =>
      sdk.client.fetch<AgentBonusDetail>(`/admin/agent-bonuses/${month}`),
    placeholderData: keepPreviousData,
  })
  if (detail.isPending)
    return (
      <Container className="p-0">
        <LoadingStatus label="Loading the month's agents…" />
      </Container>
    )
  if (isNotFound(detail.error))
    return (
      <Container>
        <Text size="small">There is no Bonus month {formatMonth(month)}.</Text>
      </Container>
    )
  if (detail.error)
    return (
      <Container>
        <Retry
          message="Could not load the month's agents."
          onRetry={() => void detail.refetch()}
        />
      </Container>
    )
  const shown = detail.data.month
  return (
    <Container
      className={clx(
        "divide-y p-0 transition-opacity duration-150 ease-out",
        detail.isPlaceholderData && "opacity-60",
      )}
      aria-busy={detail.isPlaceholderData}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="min-w-0 space-y-1">
          <Heading level="h2">{formatMonth(shown.month)}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {describeMonth(shown)}
          </Text>
        </div>
        <MonthStatus month={shown} />
      </div>
      <EvidenceWarning month={shown} />
      <Evidence month={shown} />
      <AgentsTable detail={detail.data} />
      <Text size="xsmall" className="px-6 py-3 text-ui-fg-subtle">
        Each award is the pool × the agent's points ÷ all points (
        {formatPoints(shown.all_points)}), rounded down to DKK 0.01. MTOGO
        retains the remainder.
      </Text>
    </Container>
  )
}

/**
 * The Bonus pool per Copenhagen month and how each award was reached
 * (#241), for operators. Read-only: no figure here can be changed, and it
 * shows no salary, payroll, payout or profitability figure. Shown only
 * while the backend releases agent bonuses.
 */
const AgentBonusesPage = () => {
  const [params, setParams] = useSearchParams()
  const requested = params.get("month")
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0)
  const flags = useFeatureFlag("agent_bonus")
  const months = useQuery({
    queryKey: ["admin-agent-bonuses", page],
    queryFn: () =>
      sdk.client.fetch<AgentBonusMonths>("/admin/agent-bonuses", {
        query: { limit: MONTHS_PAGE_SIZE, offset: page * MONTHS_PAGE_SIZE },
      }),
    enabled: flags.isReleased,
    placeholderData: keepPreviousData,
  })
  const selected = isStatementMonth(requested)
    ? requested
    : (months.data?.months[0]?.month ?? null)
  const navigate = (next: { month?: string | null; page?: number }) => {
    const search: Record<string, string> = {}
    const month = next.month === undefined ? selected : next.month
    if (month) search.month = month
    const nextPage = next.page ?? page
    if (nextPage) search.page = String(nextPage)
    setParams(search)
  }

  if (flags.isLoading) return <LoadingStatus label="Loading Agent bonuses…" />
  if (flags.error)
    return (
      <Retry
        message="Could not load Feature flags."
        onRetry={() => void flags.refetch()}
      />
    )
  if (!flags.isReleased)
    return (
      <Container>
        <Heading>Agent bonuses</Heading>
        <Text>Agent bonuses are not released yet.</Text>
      </Container>
    )
  const count = months.data?.count ?? 0
  const pages = Math.max(1, Math.ceil(count / MONTHS_PAGE_SIZE))
  return (
    <div className="flex flex-col gap-y-3">
      <Container className="divide-y p-0">
        <div className="space-y-1 px-6 py-4">
          <Heading>Agent bonuses</Heading>
          <Text size="small" className="text-ui-fg-subtle max-w-prose">
            The Bonus pool per Copenhagen month, in DKK: 20% of a positive
            balance of commission less reversals, MTOGO-funded compensation and
            any Carried loss. Each month is finalized once, from the 8th of the
            following month. This page is read-only.
          </Text>
        </div>
        {months.isPending && <LoadingStatus label="Loading Bonus months…" />}
        {months.error && (
          <div className="px-6 py-4">
            <Retry
              message="Could not load the Bonus months."
              onRetry={() => void months.refetch()}
            />
          </div>
        )}
        {months.data && (
          <div
            aria-busy={months.isPlaceholderData}
            className={clx(
              "transition-opacity duration-150 ease-out",
              months.isPlaceholderData && "opacity-60",
            )}
          >
            <MonthsTable
              months={months.data.months}
              selected={selected}
              onSelect={(month) => navigate({ month })}
            />
          </div>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between gap-x-4 px-6 py-3">
            <Text size="small" className="text-ui-fg-subtle">
              Page {page + 1} of {pages}
            </Text>
            <div className="flex gap-x-2">
              <Button
                size="small"
                variant="secondary"
                disabled={page === 0}
                onClick={() => navigate({ page: page - 1 })}
              >
                Newer months
              </Button>
              <Button
                size="small"
                variant="secondary"
                disabled={page + 1 >= pages}
                onClick={() => navigate({ page: page + 1 })}
              >
                Older months
              </Button>
            </div>
          </div>
        )}
      </Container>
      {selected && <MonthDetail month={selected} />}
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Agent bonuses",
  icon: Trophy,
})

export default AgentBonusesPage
