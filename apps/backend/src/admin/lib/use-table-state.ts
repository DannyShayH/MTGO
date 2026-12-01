import type {
  DataTableFilteringState,
  DataTablePaginationState,
  DataTableSortingState,
} from "@medusajs/ui"
import { useState } from "react"

/**
 * An API's `order`: a column, descending with a leading `-`. `columns`
 * renames a table column to the API's field where they differ.
 */
export const orderOf = (
  sorting: DataTableSortingState,
  columns: Record<string, string> = {},
) => `${sorting.desc ? "-" : ""}${columns[sorting.id] ?? sorting.id}`

/**
 * The order after a header click. `DataTable` cycles a column ascending,
 * descending, then unsorted (`undefined`); unsorted turns the current
 * direction instead, so every click changes the order. Falling back to the
 * default made a click on the default column do nothing.
 */
export const nextSorting = (
  current: DataTableSortingState,
  next: DataTableSortingState | undefined,
): DataTableSortingState => next ?? { id: current.id, desc: !current.desc }

/**
 * The sorting, search, filters and page of a server-side `DataTable`, as the
 * Earnings Restaurant table keeps them (#256, #289): each change starts on
 * page 1, and a new `resetKey` (another month) starts on page 1 while the
 * sorting, search and filters stay.
 */
export function useTableState(
  defaultSorting: DataTableSortingState,
  pageSize: number,
  resetKey?: string,
) {
  const [sorting, setSortingState] =
    useState<DataTableSortingState>(defaultSorting)
  const [search, setSearchState] = useState("")
  const [filtering, setFilteringState] = useState<DataTableFilteringState>({})
  const [pagination, setPagination] = useState<DataTablePaginationState>({
    pageIndex: 0,
    pageSize,
  })
  const firstPage = () => setPagination((page) => ({ ...page, pageIndex: 0 }))
  const [shownKey, setShownKey] = useState(resetKey)
  if (shownKey !== resetKey) {
    setShownKey(resetKey)
    firstPage()
  }
  const hasFilter = Object.values(filtering).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined,
  )
  return {
    sorting,
    search,
    filtering,
    pagination,
    setPagination,
    /** Whether the table shows every row in its default order. */
    isDefault:
      sorting.id === defaultSorting.id &&
      sorting.desc === defaultSorting.desc &&
      !search.trim() &&
      !hasFilter,
    setSorting: (next: DataTableSortingState | undefined) => {
      setSortingState((current) => nextSorting(current, next))
      firstPage()
    },
    setSearch: (next: string) => {
      setSearchState(next)
      firstPage()
    },
    setFiltering: (next: DataTableFilteringState) => {
      setFilteringState(next)
      firstPage()
    },
  }
}

export type TableState = ReturnType<typeof useTableState>
