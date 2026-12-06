import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  ChevronLeft,
  ChevronRight,
  ExclamationCircle,
  InformationCircleSolid,
  Trophy,
} from "@medusajs/icons"
import {
  Alert,
  Button,
  Container,
  DataTable,
  Heading,
  IconButton,
  StatusBadge,
  Text,
  Tooltip,
  clx,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  useDataTable,
  type DataTableSortingState,
} from "@medusajs/ui"
import { FetchError } from "@medusajs/js-sdk"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { Amount } from "../../components/amount"
import { CountBarChart } from "../../components/count-bar-chart"
import {
  AgentsSkeleton,
  BonusMonthSkeleton,
  MonthsTableSkeleton,
} from "../../components/agent-bonuses-skeleton"
import { TrendSkeleton } from "../../components/earnings-skeleton"
import {
  LegendMark,
  LegendSwatch,
  MonthTrend,
  type TrendColumn,
} from "../../components/month-trend"
import { sdk } from "../../lib/restaurant-api"
import {
  formatAmount,
  formatDateTime,
  formatMonth,
  formatRoundedAmount,
  isStatementMonth,
  problemText,
} from "../../lib/statement-api"
import {
  MONTHS_PAGE_SIZE,
  MONTH_STATUS_LABELS,
  formatPoints,
  isFinalizedLate,
  pageOfMonth,
  stepTargets,
  type AgentBonusAgent,
  type AgentBonusDetail,
  type AgentBonusMonth,
  type AgentBonusMonths,
} from "../../lib/agent-bonus-api"
import { viewAgents, viewMonths } from "../../lib/agent-bonus-table"
import { useTableState, type TableState } from "../../lib/use-table-state"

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

const isNotFound = (error: unknown) =>
  error instanceof FetchError && error.status === 404

/** An explanation behind an info icon, reachable by keyboard too. */
function About({ label, text }: Readonly<{ label: string; text: string }>) {
  return (
    <Tooltip content={text} maxWidth={280}>
      <button
        type="button"
        aria-label={`About ${label}: ${text}`}
        className="text-ui-fg-muted hover:text-ui-fg-subtle focus-visible:shadow-borders-focus inline-flex rounded-full align-text-bottom outline-none"
      >
        <InformationCircleSolid />
      </button>
    </Tooltip>
  )
}

/** The exact amount behind one shown to the øre, and why it has decimals. */
const poolPrecision = (amount: string) =>
  `Exactly ${formatAmount(amount)}: the pool is 20% of the balance, not rounded. Each award is rounded down to DKK 0.01.`

/** A month's one status: provisional, finalized or finalized late. */
function statusOf(month: AgentBonusMonth) {
  if (month.status === "provisional") return "provisional"
  return isFinalizedLate(month) ? "late" : "finalized"
}

/** The status in words, as the months table's filter names it. */
const statusLabel = (month: AgentBonusMonth) =>
  ({
    provisional: MONTH_STATUS_LABELS.provisional,
    finalized: MONTH_STATUS_LABELS.finalized,
    late: MONTH_STATUS_LABELS.finalized_late,
  })[statusOf(month)]

/** One badge: provisional, finalized or finalized late, never two. */
function MonthStatus({ month }: Readonly<{ month: AgentBonusMonth }>) {
  const color = { provisional: "blue", finalized: "green", late: "orange" }[
    statusOf(month)
  ] as "blue" | "green" | "orange"
  return <StatusBadge color={color}>{statusLabel(month)}</StatusBadge>
}

/** A warning mark with the evidence problems in its tooltip. */
function EvidenceMark({ month }: Readonly<{ month: AgentBonusMonth }>) {
  if (!month.evidence_warning) return null
  const text = `Incomplete financial evidence: ${month.evidence_warning.problems
    .map(problemText)
    .join("; ")}`
  return (
    <Tooltip content={text} maxWidth={280}>
      <button
        type="button"
        aria-label={text}
        className="text-ui-tag-orange-icon focus-visible:shadow-borders-focus inline-flex rounded-full outline-none"
      >
        <ExclamationCircle />
      </button>
    </Tooltip>
  )
}

const calculatedAt = (month: AgentBonusMonth) =>
  month.calculated_at ? formatDateTime(month.calculated_at) : "now"

/** When the month was finalized, or when its provisional figures were calculated. */
const updatedText = (month: AgentBonusMonth) =>
  month.finalized_at
    ? `Finalized ${formatDateTime(month.finalized_at)}`
    : `Calculated ${calculatedAt(month)}`

const poolText = (month: AgentBonusMonth) =>
  month.pool === null ? "No pool" : formatRoundedAmount(month.pool)

/** The pool as `poolText` words it, set as an amount. */
const Pool = ({ month }: Readonly<{ month: AgentBonusMonth }>) =>
  month.pool === null ? <>No pool</> : <Amount value={month.pool} />

/** What decided the month's figures, or when they were calculated. */
function describeMonth(month: AgentBonusMonth) {
  if (month.status === "finalized" && month.finalized_at) {
    const cutOff = month.cut_off_at
      ? `, counting facts recorded before ${formatDateTime(month.cut_off_at)}`
      : ""
    return `Finalized ${formatDateTime(month.finalized_at)}${cutOff}.`
  }
  return `Provisional: calculated ${calculatedAt(month)} from the facts so far, and finalized on the 8th of the following month. Until the month before it is finalized, that month's Carried loss and facts recorded late are not counted here, as in the agents' estimates.`
}

const AWARDED_FILL = "bg-ui-fg-interactive"
const RETAINED_FILL = "bg-ui-tag-purple-icon"
const LOSS_FILL = "bg-ui-tag-orange-icon"

/** A month's column: awarded and retained make the pool; a loss is drawn below zero. */
const trendColumn = (month: AgentBonusMonth): TrendColumn => {
  const awarded = Number(month.total_awarded)
  const loss = Number(month.carried_loss_out)
  return {
    month: month.month,
    segments:
      month.pool === null
        ? [{ fill: LOSS_FILL, amount: -loss }]
        : [
            { fill: AWARDED_FILL, amount: awarded },
            {
              fill: RETAINED_FILL,
              amount: Number(month.pool) - awarded,
            },
          ],
    isProvisional: month.status === "provisional",
    isFlagged: isFinalizedLate(month) || !!month.evidence_warning,
    description: [
      formatMonth(month.month),
      `pool ${poolText(month)}`,
      `total awarded ${formatRoundedAmount(month.total_awarded)}`,
      ...(loss > 0
        ? [`Carried loss out ${formatRoundedAmount(month.carried_loss_out)}`]
        : []),
      statusLabel(month).toLowerCase(),
      ...(month.evidence_warning ? ["incomplete evidence"] : []),
    ].join(", "),
  }
}

/** The pool per month (#289): how much was shared, kept, or carried as loss. */
function BonusTrend({
  months,
  selected,
  onSelect,
}: Readonly<{
  months: AgentBonusMonth[]
  selected: string | null
  onSelect: (month: string) => void
}>) {
  return (
    <section aria-labelledby="bonus-trend" className="space-y-3 px-6 py-4">
      <div className="space-y-1">
        <Heading level="h2" id="bonus-trend">
          Monthly trend
        </Heading>
        <Text size="small" className="text-ui-fg-subtle max-w-prose">
          Each column is a month's Bonus pool in DKK: the part awarded to agents
          and the part MTOGO retains. A month without a pool shows its Carried
          loss below zero. Select a month to see its figures and agents.
        </Text>
      </div>
      <MonthTrend
        columns={months.map(trendColumn)}
        selected={selected}
        onSelect={onSelect}
        label="Bonus pool per month"
        legend={
          <>
            <LegendSwatch fill={AWARDED_FILL}>Total awarded</LegendSwatch>
            <LegendSwatch fill={RETAINED_FILL}>Retained remainder</LegendSwatch>
            <LegendSwatch fill={LOSS_FILL}>Carried loss</LegendSwatch>
            <LegendMark mark="provisional">Provisional, still open</LegendMark>
            <LegendMark mark="flagged">
              Finalized late or incomplete evidence
            </LegendMark>
          </>
        }
      />
      <details>
        <summary className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover focus-visible:shadow-borders-focus txt-compact-small-plus w-fit cursor-pointer rounded outline-none">
          Show the trend as a table
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="txt-compact-small w-full min-w-[36rem] tabular-nums">
            <thead>
              <tr className="txt-compact-small-plus text-ui-fg-subtle text-left">
                <th scope="col" className="py-2 pr-3">
                  Month
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Pool
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Total awarded
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Carried loss out
                </th>
                <th scope="col" className="py-2">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-ui-border-base divide-y">
              {months.map((month) => (
                <tr key={month.month}>
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                    {formatMonth(month.month)}
                  </th>
                  <td className="py-1.5 pr-3 text-right">
                    <Pool month={month} />
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    <Amount value={month.total_awarded} />
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    <Amount value={month.carried_loss_out} />
                  </td>
                  <td className="text-ui-fg-subtle py-1.5">
                    {statusLabel(month)}
                    {month.evidence_warning && " · incomplete evidence"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

const NUMERIC = "tabular-nums whitespace-nowrap"

/** Newest first unless sorted otherwise. */
const DEFAULT_MONTH_SORTING: DataTableSortingState = { id: "month", desc: true }
const monthHelper = createDataTableColumnHelper<AgentBonusMonth>()
const monthFilters = [
  createDataTableFilterHelper<AgentBonusMonth>().accessor("status", {
    type: "multiselect",
    label: "Status",
    options: Object.entries(MONTH_STATUS_LABELS).map(([value, label]) => ({
      label,
      value,
    })),
  }),
]
/** The Bonus months (#289): the figures that decide each pool, one status each. */
function MonthsTable({
  months,
  state,
  selected,
  onSelect,
}: Readonly<{
  /** Every Bonus month, newest first; arranged here, in the browser. */
  months: AgentBonusMonth[]
  state: TableState
  selected: string | null
  onSelect: (month: string) => void
}>) {
  const shown = viewMonths(months, state)
  const columns = useMemo(
    () => [
      monthHelper.accessor("month", {
        header: "Month",
        enableSorting: true,
        sortAscLabel: "Oldest first",
        sortDescLabel: "Newest first",
        cell: ({ row }) => {
          const isSelected = row.original.month === selected
          return (
            <button
              type="button"
              aria-current={isSelected ? "true" : undefined}
              onClick={() => onSelect(row.original.month)}
              className={clx(
                "focus-visible:shadow-borders-focus -ml-2 flex items-center gap-2 rounded-md py-1 pl-2 pr-2 text-left outline-none",
                isSelected
                  ? "txt-compact-small-plus text-ui-fg-base"
                  : "text-ui-fg-interactive hover:text-ui-fg-interactive-hover",
              )}
            >
              <span
                aria-hidden
                className={clx(
                  "h-4 w-1 rounded-full",
                  isSelected ? "bg-ui-fg-interactive" : "bg-transparent",
                )}
              />
              {formatMonth(row.original.month)}
            </button>
          )
        },
      }),
      monthHelper.accessor("status", {
        header: "Status",
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <MonthStatus month={row.original} />
            <EvidenceMark month={row.original} />
          </span>
        ),
      }),
      monthHelper.display({
        id: "updated",
        header: "Updated",
        cell: ({ row }) => (
          <span className="text-ui-fg-subtle whitespace-nowrap">
            {updatedText(row.original)}
          </span>
        ),
      }),
      monthHelper.accessor("balance", {
        header: "Balance",
        align: "right",
        cell: ({ row }) => <Amount value={row.original.balance} />,
      }),
      monthHelper.accessor("pool", {
        // The header is the sort button: no info button inside it. The
        // month's Pool explains its precision.
        header: "Pool",
        align: "right",
        enableSorting: true,
        sortLabel: "Pool",
        sortAscLabel: "Lowest first",
        sortDescLabel: "Highest first",
        cell: ({ row }) => (
          <span
            className={clx(
              NUMERIC,
              row.original.pool === null && "text-ui-fg-subtle",
            )}
          >
            <Pool month={row.original} />
          </span>
        ),
      }),
      monthHelper.accessor("total_awarded", {
        header: "Total awarded",
        align: "right",
        enableSorting: true,
        sortLabel: "Total awarded",
        sortAscLabel: "Lowest first",
        sortDescLabel: "Highest first",
        cell: ({ row }) => (
          <span className={clx(NUMERIC, "txt-compact-small-plus")}>
            <Amount value={row.original.total_awarded} />
          </span>
        ),
      }),
    ],
    [selected, onSelect],
  )
  const table = useDataTable({
    data: shown.months,
    columns,
    filters: monthFilters,
    getRowId: (row) => row.month,
    rowCount: shown.count,
    sorting: { state: state.sorting, onSortingChange: state.setSorting },
    filtering: {
      state: state.filtering,
      onFilteringChange: state.setFiltering,
    },
    pagination: {
      state: state.pagination,
      onPaginationChange: state.setPagination,
    },
  })
  return (
    <section aria-labelledby="bonus-months" className="py-4">
      <Heading level="h2" id="bonus-months" className="sr-only">
        Bonus months
      </Heading>
      <div className="overflow-x-auto">
        <DataTable instance={table}>
          <DataTable.Toolbar className="flex flex-wrap gap-2">
            <DataTable.FilterMenu tooltip="Filter" />
            <DataTable.SortingMenu tooltip="Sort" />
          </DataTable.Toolbar>
          <DataTable.Table
            emptyState={{
              empty: { heading: "No Bonus month yet" },
              filtered: { heading: "No Bonus month matches" },
            }}
          />
          <DataTable.Pagination />
        </DataTable>
      </div>
    </section>
  )
}

/** A label and its value, side by side and close together. */
function Figures({
  title,
  rows,
}: Readonly<{ title: string; rows: [ReactNode, ReactNode][] }>) {
  return (
    <section className="space-y-2">
      <Text size="small" weight="plus" className="text-ui-fg-base">
        {title}
      </Text>
      <dl className="max-w-sm space-y-1.5">
        {rows.map(([label, value], index) => (
          <div key={index} className="flex justify-between gap-x-6">
            <dt className="txt-compact-small text-ui-fg-subtle">{label}</dt>
            <dd className="txt-compact-small-plus tabular-nums whitespace-nowrap">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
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

/** An award, an estimate marked as approximate, or no pool. */
function AgentAmount({
  amount,
  isApproximate,
}: Readonly<{ amount: string | null; isApproximate: boolean }>) {
  if (amount === null) return <span className="text-ui-fg-subtle">No pool</span>
  return (
    <>
      {isApproximate && <span className="text-ui-fg-muted">≈ </span>}
      <Amount value={amount} />
    </>
  )
}

const AGENTS_PAGE_SIZE = 20
/** The most months the page reads at once, as the API allows: ten years. */
const MONTHS_READ_LIMIT = 120
/** The most agents one month's read returns, as the API allows. */
const AGENTS_READ_LIMIT = 1000
/** Most points first unless sorted otherwise, as the month's read returns them. */
const DEFAULT_AGENT_SORTING: DataTableSortingState = {
  id: "points",
  desc: true,
}
/** How many agents the points bars show; the table has them all. */
const BARS_SHOWN = 10
const agentHelper = createDataTableColumnHelper<AgentBonusAgent>()
const agentFilters = [
  createDataTableFilterHelper<AgentBonusAgent>().accessor("amount", {
    type: "radio",
    label: "Earned",
    options: [
      { label: "Earned an amount", value: "amount" },
      { label: "DKK 0.00 or no pool", value: "none" },
    ],
  }),
  createDataTableFilterHelper<AgentBonusAgent>().accessor("delivery_count", {
    type: "radio",
    label: "Deliveries",
    options: [5, 10, 20].map((count) => ({
      label: `${count} or more`,
      value: String(count),
    })),
  }),
]

/**
 * Every agent of a month in one read: a month has at most a few hundred.
 * The table arranges them in the browser (`lib/agent-bonus-table.ts`), so
 * sorting, searching and paging never wait for the month's calculation.
 */
const MONTH_AGENTS_QUERY = { limit: AGENTS_READ_LIMIT, offset: 0 }

/** Who drove the month's award: the agents with most points, as bars. */
function PointsShare({
  month,
  agents,
}: Readonly<{ month: string; agents: AgentBonusAgent[] }>) {
  if (agents.length < 2) return null
  // The read lists most points first.
  const rows = agents.slice(0, BARS_SHOWN).map((row) => ({
    key: row.agent.id,
    label: row.agent.name ?? row.agent.id,
    count: Number(row.points),
  }))
  return (
    <section aria-labelledby="bonus-points-share">
      <div className="px-6 pt-4">
        <Heading level="h3" id="bonus-points-share">
          Bonus points per agent
        </Heading>
        <Text size="small" className="text-ui-fg-subtle max-w-prose">
          Points (pts) are not DKK: they decide each agent's share of the pool.
          {agents.length > BARS_SHOWN &&
            ` The ${BARS_SHOWN} agents with most points of ${agents.length}.`}
        </Text>
      </div>
      <CountBarChart
        rows={rows}
        caption={`Bonus points per agent, ${formatMonth(month)}`}
        categoryHeader="Delivery agent"
        valueHeader="Points"
        unit="pts"
        labelWidth={150}
      />
    </section>
  )
}

function AgentsTable({
  detail,
  state,
}: Readonly<{
  detail: AgentBonusDetail
  state: TableState
}>) {
  const shown = viewAgents(detail.agents, state)
  const isProvisional = detail.month.status === "provisional"
  const amountLabel = isProvisional ? "Estimate" : "Award"
  // No cell can truncate (names wrap, the rest are short figures), so every
  // column opts out of DataTable's per-cell tooltip, which made each sort
  // render 80 Radix tooltips (#290).
  const columns = useMemo(
    () => [
      agentHelper.accessor((row) => row.agent.name ?? row.agent.id, {
        id: "name",
        truncateTooltip: false,
        header: "Delivery agent",
        enableSorting: true,
        sortAscLabel: "A to Z",
        sortDescLabel: "Z to A",
        cell: ({ row }) => (
          <span className="block min-w-40 max-w-72 whitespace-normal break-words">
            {row.original.agent.name ?? (
              <span className="text-ui-fg-subtle">{row.original.agent.id}</span>
            )}
          </span>
        ),
      }),
      agentHelper.accessor("delivery_count", {
        truncateTooltip: false,
        header: "Deliveries",
        align: "right",
        enableSorting: true,
        sortLabel: "Deliveries",
        sortAscLabel: "Fewest first",
        sortDescLabel: "Most first",
        cell: ({ row }) => (
          <span className={NUMERIC}>{row.original.delivery_count}</span>
        ),
      }),
      agentHelper.accessor("points", {
        truncateTooltip: false,
        header: "Points",
        align: "right",
        enableSorting: true,
        sortLabel: "Points",
        sortAscLabel: "Lowest first",
        sortDescLabel: "Highest first",
        cell: ({ row }) => (
          <span className={NUMERIC}>
            {formatPoints(row.original.points)}{" "}
            <span className="text-ui-fg-muted">pts</span>
          </span>
        ),
      }),
      agentHelper.accessor("amount", {
        truncateTooltip: false,
        header: amountLabel,
        align: "right",
        enableSorting: true,
        sortLabel: amountLabel,
        sortAscLabel: "Lowest first",
        sortDescLabel: "Highest first",
        cell: ({ row }) => (
          <span className={clx(NUMERIC, "txt-compact-small-plus")}>
            <AgentAmount
              amount={row.original.amount}
              isApproximate={isProvisional}
            />
          </span>
        ),
      }),
    ],
    [amountLabel, isProvisional],
  )
  const table = useDataTable({
    data: shown.agents,
    columns,
    filters: agentFilters,
    getRowId: (row) => row.agent.id,
    rowCount: shown.count,
    search: {
      state: state.search,
      onSearchChange: state.setSearch,
      // Searching is in the browser: no request to wait for.
      debounce: 100,
    },
    sorting: { state: state.sorting, onSortingChange: state.setSorting },
    filtering: {
      state: state.filtering,
      onFilteringChange: state.setFiltering,
    },
    pagination: {
      state: state.pagination,
      onPaginationChange: state.setPagination,
    },
  })
  return (
    <section aria-labelledby="bonus-agents" className="py-4">
      <div className="px-6 pb-3">
        <Heading level="h3" id="bonus-agents">
          Delivery agents
        </Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Each agent's deliveries, points and{" "}
          {isProvisional ? "estimate so far" : "award"} for{" "}
          {formatMonth(detail.month.month)}.
        </Text>
      </div>
      <div className="overflow-x-auto">
        <DataTable instance={table}>
          <DataTable.Toolbar className="flex flex-wrap gap-2">
            <DataTable.FilterMenu tooltip="Filter" />
            <DataTable.Search placeholder="Search agents" />
            <DataTable.SortingMenu tooltip="Sort" />
          </DataTable.Toolbar>
          <DataTable.Table
            emptyState={{
              empty: {
                heading: "No delivered Orders earned points this month",
              },
              filtered: {
                heading: "No agent matches",
                description:
                  "Try another name, or clear the search and filters.",
              },
            }}
          />
          <DataTable.Pagination />
        </DataTable>
      </div>
    </section>
  )
}

/** Press feedback for the month step: instant, small, off for reduced motion. */
const PRESSABLE =
  "transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"

/** The read of a month and every one of its agents. */
const monthAgentsQuery = (month: string) => ({
  queryKey: ["admin-agent-bonus", month, MONTH_AGENTS_QUERY],
  queryFn: () =>
    sdk.client.fetch<AgentBonusDetail>(`/admin/agent-bonuses/${month}`, {
      query: MONTH_AGENTS_QUERY,
    }),
})

/**
 * The previous and next month buttons (#289), side by side before the
 * month's name, so they stay in place whatever the name's length and can
 * be pressed again and again. Pointing at or focusing one starts reading
 * its month, so the agents are often there by the time it is pressed.
 */
function MonthStep({
  previous,
  next,
  onSelect,
}: Readonly<{
  previous: string | null
  next: string | null
  onSelect: (month: string) => void
}>) {
  const queryClient = useQueryClient()
  const step = (
    target: string | null,
    label: string,
    Icon: typeof ChevronLeft,
  ) => {
    const prefetch = () => {
      if (target) void queryClient.prefetchQuery(monthAgentsQuery(target))
    }
    return (
      <IconButton
        size="base"
        variant="transparent"
        className={PRESSABLE}
        aria-label={target ? `${label}: ${formatMonth(target)}` : label}
        disabled={!target}
        onPointerEnter={prefetch}
        onFocus={prefetch}
        onClick={() => target && onSelect(target)}
      >
        <Icon />
      </IconButton>
    )
  }
  return (
    <div className="flex shrink-0 items-center">
      {step(previous, "Previous month", ChevronLeft)}
      {step(next, "Next month", ChevronRight)}
    </div>
  )
}

function MonthDetail({
  month,
  months,
  onSelect,
}: Readonly<{
  month: string
  /** The months already read, newest first, when they are. */
  months: AgentBonusMonth[] | undefined
  onSelect: (month: string) => void
}>) {
  // Another month starts on its first page, as in Earnings.
  const table = useTableState(DEFAULT_AGENT_SORTING, AGENTS_PAGE_SIZE, month)
  // Read once per month; only the agents wait for it.
  const detail = useQuery(monthAgentsQuery(month))
  // The month's figures are in the months already read, so the card, its
  // heading and the month step show at once, and only the agents wait.
  const shown = months?.find((row) => row.month === month) ?? detail.data?.month
  const targets = (months && stepTargets(months, month)) ?? {
    previous: detail.data?.previous_month ?? null,
    next: detail.data?.next_month ?? null,
  }
  if (!shown) {
    if (isNotFound(detail.error))
      return (
        <Container>
          <Text size="small">
            There is no Bonus month {formatMonth(month)}.
          </Text>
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
    return <BonusMonthSkeleton label="Loading the month's agents…" />
  }
  const isProvisional = shown.status === "provisional"
  const agents = (() => {
    if (detail.data)
      return (
        <>
          <PointsShare month={shown.month} agents={detail.data.agents} />
          <AgentsTable detail={detail.data} state={table} />
        </>
      )
    if (detail.error)
      return (
        <div className="px-6 py-4">
          <Retry
            message="Could not load the month's agents."
            onRetry={() => void detail.refetch()}
          />
        </div>
      )
    return <AgentsSkeleton label="Loading the month's agents…" />
  })()
  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <MonthStep
            previous={targets.previous}
            next={targets.next}
            onSelect={onSelect}
          />
          <Heading level="h2" aria-live="polite" className="min-w-0">
            {formatMonth(shown.month)}
          </Heading>
        </div>
        <span className="flex items-center gap-1.5">
          <MonthStatus month={shown} />
          <EvidenceMark month={shown} />
        </span>
      </div>
      <div className="space-y-4 px-6 py-4">
        <Text size="small" className="text-ui-fg-subtle max-w-prose">
          {describeMonth(shown)}
        </Text>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <dt className="txt-compact-small text-ui-fg-subtle flex items-center gap-1">
              Pool (20% of a positive balance)
              {shown.pool !== null && (
                <About label="Pool" text={poolPrecision(shown.pool)} />
              )}
            </dt>
            <dd className="text-ui-fg-base txt-xlarge-plus tabular-nums">
              <Pool month={shown} />
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="txt-compact-small text-ui-fg-subtle">
              Total {isProvisional ? "estimated" : "awarded"}
            </dt>
            <dd className="text-ui-fg-base txt-xlarge-plus tabular-nums">
              <Amount value={shown.total_awarded} />
            </dd>
          </div>
        </dl>
      </div>
      <EvidenceWarning month={shown} />
      <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2">
        <Figures
          title="Funding"
          rows={[
            ["Commission", <Amount value={shown.commission} />],
            ["Reversals", <Amount value={shown.reversals} />],
            ["Compensation", <Amount value={shown.compensation} />],
            ["Carried loss in", <Amount value={shown.carried_loss_in} />],
            ["Balance", <Amount value={shown.balance} />],
          ]}
        />
        <Figures
          title="Sharing"
          rows={[
            ["Pool", <Pool month={shown} />],
            ["Total awarded", <Amount value={shown.total_awarded} />],
            ["Retained remainder", <Amount value={shown.retained_remainder} />],
            ["Carried loss out", <Amount value={shown.carried_loss_out} />],
          ]}
        />
      </div>
      {agents}
      <Text size="xsmall" className="px-6 py-3 text-ui-fg-subtle">
        Each award is the pool × the agent's points ÷ all points (
        {formatPoints(shown.all_points)} pts), rounded down to DKK 0.01. MTOGO
        retains the remainder.
      </Text>
    </Container>
  )
}

/**
 * Every Bonus month in one read, newest first: twelve a year, so a few
 * hundred at most. The trend shows the latest twelve, and the months table
 * arranges them all in the browser (`lib/agent-bonus-table.ts`), so sorting
 * and filtering never wait for the open months' calculation.
 */
const ALL_MONTHS_QUERY = {
  order: "-month",
  limit: MONTHS_READ_LIMIT,
  offset: 0,
}

/**
 * The Bonus pool per Copenhagen month and how each award was reached
 * (#241), for operators: a trend, the months and one month at a time with
 * its agents (#289). Read-only: no figure here can be changed, and it shows
 * no salary, payroll, payout or profitability figure.
 */
const AgentBonusesPage = () => {
  const [params, setParams] = useSearchParams()
  const requested = params.get("month")
  const monthsTable = useTableState(DEFAULT_MONTH_SORTING, MONTHS_PAGE_SIZE)
  // The latest twelve months, newest first: the trend, and the default month.
  const trend = useQuery({
    queryKey: ["admin-agent-bonuses", ALL_MONTHS_QUERY],
    queryFn: () =>
      sdk.client.fetch<AgentBonusMonths>("/admin/agent-bonuses", {
        query: ALL_MONTHS_QUERY,
      }),
  })
  const newest = trend.data?.months[0]?.month ?? null
  const selected = isStatementMonth(requested) ? requested : newest
  // Each selection is a history entry, so Back returns to the earlier month.
  const select = (month: string) => setParams({ month })
  // In the default order the table follows the month on screen, however it
  // was chosen (the trend, the step, a link or Back), to the page holding it.
  const [followed, setFollowed] = useState<string | null>(null)
  if (selected && newest && selected !== followed) {
    setFollowed(selected)
    if (monthsTable.isDefault)
      monthsTable.setPagination((page) => ({
        ...page,
        pageIndex: pageOfMonth(newest, selected, MONTHS_PAGE_SIZE),
      }))
  }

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
        {/* Unannounced: the month below announces the load once. */}
        {trend.isPending && <TrendSkeleton />}
        {trend.error && (
          <div className="px-6 py-4">
            <Retry
              message="Could not load the Bonus months."
              onRetry={() => void trend.refetch()}
            />
          </div>
        )}
        {trend.isPending && <MonthsTableSkeleton />}
        {trend.data && trend.data.months.length > 0 && (
          <BonusTrend
            months={trend.data.months.slice(0, MONTHS_PAGE_SIZE)}
            selected={selected}
            onSelect={select}
          />
        )}
        {trend.data && (
          <MonthsTable
            months={trend.data.months}
            state={monthsTable}
            selected={selected}
            onSelect={select}
          />
        )}
      </Container>
      {selected ? (
        <MonthDetail
          month={selected}
          months={trend.data?.months}
          onSelect={select}
        />
      ) : (
        trend.isPending && <BonusMonthSkeleton label="Loading Agent bonuses…" />
      )}
    </div>
  )
}

export const config = defineRouteConfig({
  label: "Agent bonuses",
  icon: Trophy,
})

export default AgentBonusesPage
