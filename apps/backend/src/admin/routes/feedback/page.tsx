import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Star } from "@medusajs/icons"
import {
  Alert,
  Button,
  Container,
  DataTable,
  Heading,
  Label,
  Select,
  StatusBadge,
  Text,
  clx,
  createDataTableColumnHelper,
  createDataTableFilterHelper,
  useDataTable,
} from "@medusajs/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { memo, useId, useMemo, useState } from "react"
import { CountBarChart } from "../../components/count-bar-chart"
import { LoadingStatus } from "../../components/loading-status"
import {
  DEFAULT_FEEDBACK_SORTING,
  viewSubjects,
  type FeedbackSubject,
} from "../../lib/feedback-table"
import { sdk } from "../../lib/restaurant-api"
import { useTableState, type TableState } from "../../lib/use-table-state"

type Summary = Omit<FeedbackSubject, "id" | "name" | "is_active">
type PeriodKey = "last_30_days" | "previous_month" | "all_time"
type Period = { key: PeriodKey; from: string | null; to: string | null }
type Statistics = {
  period: Period
  experience: Summary
  restaurants: FeedbackSubject[]
  agents: FeedbackSubject[]
}

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "last_30_days", label: "Last 30 days" },
  { key: "previous_month", label: "Previous calendar month" },
  { key: "all_time", label: "All time" },
]

const copenhagenDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const copenhagenMonth = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  month: "long",
  year: "numeric",
})

/** The resolved period in Copenhagen time; `to` is exclusive. */
function describePeriod({ key, from, to }: Period) {
  if (!from || !to) return "All delivered Orders"
  const lastIncluded = new Date(new Date(to).getTime() - 1)
  if (key === "previous_month") return copenhagenMonth.format(lastIncluded)
  return `${copenhagenDate.format(new Date(from))} – ${copenhagenDate.format(lastIncluded)}`
}

const STARS = [5, 4, 3, 2, 1] as const
const starLabel = (n: number) => (n === 1 ? "1 star" : `${n} stars`)

function Average({ summary }: Readonly<{ summary: Summary }>) {
  return summary.average === null ? (
    <span className="text-ui-fg-muted">No ratings</span>
  ) : (
    <>{summary.average.toFixed(1)}</>
  )
}

/** A count in a table, greyed out when zero so the real counts stand out. */
function Count({ value }: Readonly<{ value: number }>) {
  return <span className={clx(!value && "text-ui-fg-muted")}>{value}</span>
}

const NUMERIC = "tabular-nums"
const PAGE_SIZE = 20

const columnHelper = createDataTableColumnHelper<FeedbackSubject>()
const filterHelper = createDataTableFilterHelper<FeedbackSubject>()
const FILTERS = [
  filterHelper.accessor("average", {
    type: "radio",
    label: "Rating",
    options: [
      { label: "Has ratings", value: "rated" },
      { label: "No ratings", value: "unrated" },
    ],
  }),
  filterHelper.accessor("count", {
    type: "radio",
    label: "Minimum ratings",
    options: [1, 5, 20].map((count) => ({
      label: `${count}+`,
      value: String(count),
    })),
  }),
  filterHelper.accessor("is_active", {
    type: "radio",
    label: "Status",
    options: [
      { label: "Active", value: "active" },
      { label: "Inactive", value: "inactive" },
    ],
  }),
]
const figureSorting = (label: string) => ({
  enableSorting: true,
  sortLabel: label,
  sortAscLabel: "Lowest first",
  sortDescLabel: "Highest first",
})
/**
 * Every cell opts out of DataTable's truncation tooltip: none can overflow,
 * and a Radix tooltip in each of 180 cells made a sort take ~60 ms (#290).
 */
const COLUMNS = [
  columnHelper.accessor("name", {
    truncateTooltip: false,
    header: "Name",
    enableSorting: true,
    sortLabel: "Name",
    sortAscLabel: "A–Z",
    sortDescLabel: "Z–A",
    cell: ({ row }) => (
      <span className="flex min-w-56 max-w-80 flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal break-words">
        {row.original.name}
        {!row.original.is_active && (
          <StatusBadge color="grey">Inactive</StatusBadge>
        )}
      </span>
    ),
  }),
  columnHelper.accessor("average", {
    truncateTooltip: false,
    header: "Average",
    align: "right",
    ...figureSorting("Average"),
    cell: ({ row }) => (
      <span className={clx(NUMERIC, "font-medium")}>
        <Average summary={row.original} />
      </span>
    ),
  }),
  columnHelper.accessor("count", {
    truncateTooltip: false,
    header: "Ratings",
    align: "right",
    ...figureSorting("Ratings"),
    cell: ({ row }) => <Count value={row.original.count} />,
  }),
  ...STARS.map((n) =>
    columnHelper.accessor((row) => row.distribution[n] ?? 0, {
      id: `stars_${n}`,
      truncateTooltip: false,
      header: starLabel(n),
      align: "right",
      cell: ({ row }) => <Count value={row.original.distribution[n] ?? 0} />,
    }),
  ),
  columnHelper.accessor("delivered_orders", {
    truncateTooltip: false,
    header: "Delivered Orders",
    align: "right",
    ...figureSorting("Delivered Orders"),
    cell: ({ row }) => <Count value={row.original.delivered_orders} />,
  }),
]

/**
 * A table re-renders only when its own rows or view change: a sort in one
 * table leaves the other alone. `useTableState`'s setters are new on each
 * render but only call state setters, so they are not compared.
 */
const isSameTable = (
  before: Readonly<{ rows: FeedbackSubject[]; state: TableState }>,
  after: Readonly<{ rows: FeedbackSubject[]; state: TableState }>,
) =>
  before.rows === after.rows &&
  before.state.sorting === after.state.sorting &&
  before.state.search === after.state.search &&
  before.state.filtering === after.state.filtering &&
  before.state.pagination === after.state.pagination

const SubjectTable = memo(function SubjectTable({
  title,
  description,
  noun,
  rows,
  state,
}: Readonly<{
  title: string
  description: string
  /** What a row is, plural, for the search and row count. */
  noun: string
  rows: FeedbackSubject[]
  state: TableState
}>) {
  const headingId = useId()
  const { sorting, search, filtering, pagination } = state
  const shown = useMemo(
    () => viewSubjects(rows, { sorting, search, filtering, pagination }),
    [rows, sorting, search, filtering, pagination],
  )
  const table = useDataTable({
    data: shown.rows,
    columns: COLUMNS,
    filters: FILTERS,
    getRowId: (row) => row.id,
    rowCount: shown.count,
    search: {
      state: search,
      onSearchChange: state.setSearch,
      // Searching is in the browser: no request to wait for.
      debounce: 100,
    },
    sorting: { state: sorting, onSortingChange: state.setSorting },
    filtering: { state: filtering, onFilteringChange: state.setFiltering },
    pagination: { state: pagination, onPaginationChange: state.setPagination },
  })
  const clearFilters = () => {
    state.setSearch("")
    state.setFiltering({})
  }
  return (
    <Container className="divide-y p-0">
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h2" id={headingId}>
          {title}
        </Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {description}
        </Text>
      </div>
      {rows.length === 0 ? (
        <Text
          size="small"
          leading="compact"
          className="px-6 py-4 text-ui-fg-subtle"
        >
          No delivered Orders in this period.
        </Text>
      ) : (
        <section aria-labelledby={headingId} className="overflow-x-auto">
          <DataTable instance={table}>
            <DataTable.Toolbar className="flex flex-wrap gap-2">
              <DataTable.FilterMenu tooltip="Filter" />
              <DataTable.Search placeholder={`Search ${noun}`} />
              <DataTable.SortingMenu tooltip="Sort" />
            </DataTable.Toolbar>
            <DataTable.Table
              emptyState={{
                filtered: {
                  custom: (
                    <div className="flex flex-col items-center gap-y-3 py-6">
                      <div className="flex flex-col items-center gap-y-1">
                        <Text size="small" leading="compact" weight="plus">
                          No {noun} match
                        </Text>
                        <Text
                          size="small"
                          leading="compact"
                          className="text-ui-fg-subtle"
                        >
                          Try another name, or clear the search and filters.
                        </Text>
                      </div>
                      <Button
                        size="small"
                        variant="secondary"
                        onClick={clearFilters}
                      >
                        Clear filters
                      </Button>
                    </div>
                  ),
                },
              }}
            />
            <DataTable.Pagination
              // Replaces Medusa UI's whole default, so every word is given.
              translations={{
                of: "of",
                results: noun,
                pages: "pages",
                prev: "Prev",
                next: "Next",
              }}
            />
          </DataTable>
        </section>
      )}
    </Container>
  )
}, isSameTable)

/** Each table's sort, search and filters, kept across Periods (#290). */
type TableStates = { restaurants: TableState; agents: TableState }

/**
 * Memoized: a table's sort, search or filter re-renders the page, and the
 * chart's props never change with it, so it is not redrawn (#290).
 */
const Experience = memo(function Experience({
  experience,
  period,
}: Readonly<{ experience: Summary; period: string }>) {
  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading level="h2">Overall experience</Heading>
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {experience.count} of {experience.delivered_orders} delivered Orders
            rated, {period}
          </Text>
        </div>
        <div className="flex items-baseline gap-x-1.5">
          <Text
            size="xlarge"
            leading="compact"
            weight="plus"
            className="tabular-nums"
          >
            {experience.average === null ? "–" : experience.average.toFixed(1)}
          </Text>
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {experience.average === null ? "no ratings" : "out of 5"}
          </Text>
        </div>
      </div>
      <CountBarChart
        rows={STARS.map((n) => ({
          key: String(n),
          label: starLabel(n),
          count: experience.distribution[n] ?? 0,
        }))}
        total={experience.count}
        categoryHeader="Rating"
        valueHeader="Ratings"
        labelWidth={72}
        caption={`Overall experience ratings by stars, ${period}, ${experience.count} ratings`}
      />
    </Container>
  )
})

function StatisticsBody({
  statistics,
  tables,
}: Readonly<{ statistics: Statistics; tables: TableStates }>) {
  const { experience, restaurants, agents } = statistics
  const period = describePeriod(statistics.period)
  return (
    <>
      <Experience experience={experience} period={period} />
      <SubjectTable
        title="Restaurants"
        description="Food rating per Restaurant"
        noun="Restaurants"
        rows={restaurants}
        state={tables.restaurants}
      />
      <SubjectTable
        title="Delivery agents"
        description="Agent rating per Delivery agent"
        noun="agents"
        rows={agents}
        state={tables.agents}
      />
    </>
  )
}

const FeedbackPage = () => {
  const periodLabelId = useId()
  const [period, setPeriod] = useState<PeriodKey>("last_30_days")
  // Kept here, not in the tables, so a Period that is still loading or fails
  // keeps them; another Period starts each table on page 1.
  const tables = {
    restaurants: useTableState(DEFAULT_FEEDBACK_SORTING, PAGE_SIZE, period),
    agents: useTableState(DEFAULT_FEEDBACK_SORTING, PAGE_SIZE, period),
  }
  const statistics = useQuery({
    queryKey: ["feedback-statistics", period],
    queryFn: () =>
      sdk.client.fetch<Statistics>("/admin/feedback/statistics", {
        query: { period },
      }),
    placeholderData: keepPreviousData,
  })
  const isSwitching = statistics.isFetching && statistics.isPlaceholderData
  let body = (
    <Container className="p-0">
      <LoadingStatus label="Loading Feedback…" />
    </Container>
  )
  if (statistics.data)
    body = (
      <div
        aria-busy={isSwitching}
        className={clx(
          "flex flex-col gap-y-3 transition-opacity duration-150 ease-out",
          isSwitching && "opacity-60",
        )}
      >
        <StatisticsBody statistics={statistics.data} tables={tables} />
      </div>
    )
  else if (!statistics.isLoading)
    body = <Alert variant="error">Could not load Feedback statistics.</Alert>
  return (
    <div className="flex flex-col gap-y-3">
      <Container className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading>Feedback</Heading>
          <Text
            size="small"
            leading="compact"
            className="text-ui-fg-subtle"
            aria-live="polite"
          >
            {statistics.data
              ? `Delivered Orders by handover time, Copenhagen: ${describePeriod(statistics.data.period)}`
              : "Delivered Orders by handover time"}
          </Text>
        </div>
        <div className="flex w-full items-center gap-x-2 sm:w-auto">
          <Label
            id={periodLabelId}
            size="small"
            weight="plus"
            className="shrink-0"
          >
            Period
          </Label>
          <div className="w-full sm:w-56">
            <Select
              size="small"
              value={period}
              onValueChange={(value) => setPeriod(value as PeriodKey)}
            >
              <Select.Trigger aria-labelledby={periodLabelId}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {PERIODS.map(({ key, label }) => (
                  <Select.Item key={key} value={key}>
                    {label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
        </div>
      </Container>
      {body}
    </div>
  )
}

export const config = defineRouteConfig({ label: "Feedback", icon: Star })
export default FeedbackPage
