import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { measureQueries } from "../../src/scripts/earnings-performance-measurement"
import { requestScope } from "./request-scope"

/**
 * How many more queries a read may issue when what it reads grows (#315,
 * #319): more rows on a list's page, or more Restaurants in an Earnings
 * month. A read that queries once per row or per Restaurant adds at least one
 * query for each, so a few more of them exceed it.
 */
export const QUERY_COUNT_TOLERANCE = 2

/** The smaller and larger first page a list guard compares (#319). */
export const SMALL_PAGE = 2
export const LARGE_PAGE = 10

type ApiResponse<Body> = { status: number; data: Body }
type ScopeHeaders = Record<string, string>

/**
 * The number of database queries one request issues, counting only that
 * request's own queries on the shared PG connection (#315, #325). It reads
 * three times and requires the same count each time, so a count that depends
 * on background work or on warm-up fails here instead of passing by chance.
 * `read` must send the headers it is given.
 */
export async function requestQueries(
  container: MedusaContainer,
  read: (headers: ScopeHeaders) => Promise<{ status: number }>,
) {
  const knex = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const { headers, isActive } = requestScope()
  const counts: number[] = []
  for (let attempt = 0; attempt < 3; attempt++) {
    let status = 0
    const { queries } = await measureQueries(
      knex,
      "request",
      async () => {
        ;({ status } = await read(headers))
      },
      isActive,
    )
    expect(status).toBe(200)
    counts.push(queries)
  }
  expect(new Set(counts).size).toBe(1)
  // A scope that tags nothing would count no query at all.
  expect(counts[0]).toBeGreaterThan(0)
  return counts[0]
}

/**
 * Guards a list read against per-row queries (#319): its first page with
 * `SMALL_PAGE` rows and with `LARGE_PAGE` rows issues the same number of
 * queries, within `QUERY_COUNT_TOLERANCE`. Seed more than `LARGE_PAGE` listed
 * rows first; `rowsOf` names the response's rows, so a page shorter than
 * asked fails instead of comparing two small pages.
 */
export async function expectPageQueriesIndependentOfSize<Body>(
  container: MedusaContainer,
  readPage: (
    limit: number,
    headers: ScopeHeaders,
  ) => Promise<ApiResponse<Body>>,
  rowsOf: (body: Body) => unknown[],
) {
  const queriesFor = (limit: number) =>
    requestQueries(container, async (headers) => {
      const response = await readPage(limit, headers)
      expect(rowsOf(response.data)).toHaveLength(limit)
      return response
    })
  const small = await queriesFor(SMALL_PAGE)
  const large = await queriesFor(LARGE_PAGE)
  expect(large).toBeLessThanOrEqual(small + QUERY_COUNT_TOLERANCE)
  return { small, large }
}
