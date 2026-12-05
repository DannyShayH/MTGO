---
title: Admin list query guards
description: How the Admin Refunds, Orders and Deliveries lists are kept from issuing one database query per row.
---

Issue #319 guards the Admin list pages against per-row queries: Refunds
(`GET /admin/refunds`), Orders (`GET /admin/orders`) and the two Deliveries
lists (`GET /admin/deliveries/attention` and `GET /admin/deliveries/unclaimed`).

A timing check in CI would not catch this kind of scaling problem. The CI data
is small and the runners are fast, which is how Earnings passed CI while it
read each Restaurant separately (#292). So the guard checks the property that
matters instead: the number of database queries a list read issues must not
grow with the number of rows on its page.

## How the guard works

Each list's HTTP spec seeds eleven rows, then reads the first page with
`limit=2` and with `limit=10` (`SMALL_PAGE` and `LARGE_PAGE`). The read with
ten rows may issue at most `QUERY_COUNT_TOLERANCE` (two) more queries than the
read with two. A per-row read adds at least one query for each of the eight
extra rows, so it fails.

The seeded rows take each branch of the read that looks something up: some
refunds carry an operator's retry beside the Restaurant staff's attempt, some
attention rows have an assigned agent, and the unclaimed deliveries have
eligible agents to name.

| List                         | Spec                              |
| ---------------------------- | --------------------------------- |
| Refunds                      | `operator-refunds.spec.ts`        |
| Orders                       | `partner-order-placement.spec.ts` |
| Deliveries needing attention | `delivery-attention.spec.ts`      |
| Unclaimed deliveries         | `delivery-assignment.spec.ts`     |

The shared helper is `apps/backend/integration-tests/helpers/query-count.ts`:

- `requestQueries` counts the queries of one request on the PG connection. It
  uses `measureQueries` and the request scope from #325, so scheduled jobs and
  subscribers that share the connection are not counted. It reads three times
  and requires the same count each time.
- `expectPageQueriesIndependentOfSize` reads the page with two and with ten
  rows. It also checks that each page holds as many rows as asked for, so two
  short pages cannot pass by accident.

The [Earnings query-count guard](/MTGO/quality/earnings-performance/#the-query-count-guard)
uses `requestQueries` too.

## Evidence

When the guards were added, none of the four lists issued a query per row, so
there was nothing to fix. To check that the guards catch the regression, a
query per row was added to two reads for a moment, and both specs failed:

| Read                                    | Two rows | Ten rows |
| --------------------------------------- | -------: | -------: |
| Refunds, one query per refund           |       10 |       18 |
| Attention, one query per assigned agent |        5 |       11 |
