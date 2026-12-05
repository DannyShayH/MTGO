---
title: Earnings performance
description: How the Admin Earnings page performs under twenty simultaneous journeys on the 100-Customer, 500-Order baseline, with its query count guarded against the number of Restaurants.
---

Issue #315 measures the Admin Earnings page over HTTP, the way the other
reporting reads are measured (ADR-0014, product acceptance: 95% of ordinary
requests within two seconds), and guards the cause of an earlier regression:
on staging, Earnings took 8–10 seconds to open because `readSummaries`
(`apps/backend/src/workflows/restaurant-finance/earnings.ts`) read every
Restaurant's statement one at a time (#292). The CI database has only two
Restaurants, too few to show that cost in a timing check, so
`admin-earnings.spec.ts` now also asserts that reading a month's Earnings
costs the same number of database queries with six Restaurants as with two.

## Running it

From `apps/backend`, on a disposable (`medusa_ci_*`), local or staging
database that holds the
[statement verification population](/MTGO/product/restaurant-statement-population/)
(`seed-statement-population.ts`, #235), start the backend and run:

```bash
npx medusa exec ./src/scripts/check-earnings-performance.ts
```

The script prints one JSON report: the Restaurant and Order counts, the
timings by read and the reconciliation against each Restaurant's own
statement. `MEDUSA_BACKEND_URL` names another backend (default
`http://localhost:9000`), and `EARNINGS_PERFORMANCE_ROUNDS` sets the number
of timing rounds (default 5). Requests are signed with a short-lived
operator token made with the backend's JWT secret, so no password is needed.
It exits non-zero when fewer than 95% of the reads answered within two
seconds, or an Earnings row disagrees with its Restaurant's own statement.

On a Droplet, run it through the migrate container, as the
[staging runbook](/MTGO/quality/staging-deployment/#reporting-reads-performance-checks)
records, against the backend on the Compose network (#316):

```bash
sudo mtogo-deploy.sh compose run --rm -T -e MEDUSA_BACKEND_URL=http://backend:9000 migrate npm exec --no -- medusa exec ./src/scripts/check-earnings-performance.js
```

## Workload

Each journey opens the Earnings page as an operator would: `GET
/admin/earnings` (the trend) and `GET /admin/earnings/{current month}` at
the same time, then `GET /admin/earnings/{previous month}`. That is 3 reads
per journey, 20 simultaneous journeys x 5 rounds = 300 timed reads, after
one unmeasured warm-up journey. **Target:** 95% of reads within 2000 ms.

The population: 100 Customers, 500 Orders over three Copenhagen months at
four Restaurants (Trattoria Sankt Hans, Phở & Bánh Mì Vesterbro, Smørrebrød
ved Søerne, Frederiksberg Curry House).

**Environment:** the backend in `medusa develop` mode
(`DISABLE_MEDUSA_ADMIN=true`), in-memory locking (no Redis), on a disposable
loopback PostgreSQL database in the project's devcontainer, shared with the
editor and its agents: Node v24.22.3, Linux
6.6.87.2-microsoft-standard-WSL2, 12 x AMD Ryzen 7 PRO 6850U with Radeon
Graphics, 9 GB.

## Result, 4 December 2026

Three consecutive runs on `medusa_ci_earnings_performance_315`, right after
seeding, show the target right at its edge on this shared, unbuilt
development server — the first run missed it, the next two met it:

| Run | Requests | Within 2 s | p50 ms | p95 ms | Max ms | Met |
| --- | -------: | ---------: | -----: | -----: | -----: | :-: |
| 1   |      300 |      93.3% |    718 |   2395 |   3556 | No  |
| 2   |      300 |      95.3% |    667 |   1990 |   2537 | Yes |
| 3   |      300 |      97.0% |    661 |   1924 |   2173 | Yes |

By read, run 1 (the one that missed the target):

| Read           | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| -------------- | -------: | ---------: | -----: | -----: | -----: |
| trend          |      100 |      90.0% |   1155 |   2858 |   3556 |
| current month  |      100 |      90.0% |   1216 |   2983 |   3516 |
| previous month |      100 |     100.0% |     20 |     60 |    184 |

The previous month is cheap: it is calculated once, closed, and read from
its stored summary. The trend and the current month both calculate every
open Restaurant's statement live and cost about the same; a cold run (JIT,
connection pool, first queries) pushes both over two seconds for some
requests under twenty-way concurrency on this shared host, and later runs
settle under it. **No run failed a request and no Earnings row disagreed
with its Restaurant's statement in any run.** These numbers show this
exercise dataset and this shared devcontainer, not production capacity.

## Droplet evidence

Measured on the staging Droplet on 5 December 2026 (#327), on staging's own
data: 33 Restaurants and 4,472 Orders. The run used release `43191e01`, `STAGING_SPLIT_WORKER=false` (the finance
jobs share the backend process), on 1 shared vCPU (`DO-Regular`) with 2 GB,
and the commands in the
[staging runbook](/MTGO/quality/staging-deployment/#reporting-reads-performance-checks).

**Reconciliation passed** for December and November, for all 33 Restaurants.

| Date       | Release    | Worker mode | Requests | Failed | Within 2 s | p50 ms | p95 ms | Max ms | Met |
| ---------- | ---------- | ----------- | -------: | -----: | ---------: | -----: | -----: | -----: | :-: |
| 2026‑12‑05 | `43191e01` | in process  |      300 |    178 |      27.3% | 10,802 | 12,123 | 14,104 | No  |

| Read           | Requests | Failed | Within 2 s | p50 ms | p95 ms | Max ms |
| -------------- | -------: | -----: | ---------: | -----: | -----: | -----: |
| Trend          |      100 |     85 |       0.0% | 10,997 | 12,143 | 14,104 |
| Current month  |      100 |     93 |       0.0% | 11,060 | 12,147 | 13,319 |
| Previous month |      100 |      0 |      82.0% |    646 |  2,168 |  2,989 |

178 of the 300 requests did not answer 200. The report does not record which
status they returned. The closed previous month is fast; the trend and the
open month are not.
[#328](https://github.com/DannyShayH/MTGO/issues/328) finds the failure and
brings both reads within the target. The query-count guard below is a
separate check: it keeps the query count from growing with the number of
Restaurants, but does not bound the time of a single read.

## The query-count guard

`admin-earnings.spec.ts` reads one month's Earnings with the harness's two
seeded Restaurants, counting queries with `measureQueries`
(`apps/backend/src/scripts/earnings-performance-measurement.ts`, the same
helper `check-earnings-performance.ts` once used to measure the regression
in #292), then creates four more Restaurants and reads the same month again.
Every Restaurant has one delivered Order before its read, so a read that
skipped Restaurants without Orders could not hide a per-Restaurant loop. The
query count must not grow by more than a small, fixed tolerance. The count
comes from `requestQueries` in
`apps/backend/integration-tests/helpers/query-count.ts`, which the
[Admin list query guards](/MTGO/quality/list-query-guards/) share (#319).

Reverting `readSummaries` to one statement read per Restaurant (the
regression #292 fixed) raises the query count from 34 to 92 over the same
four extra Restaurants — about 17 queries each, confirming the guard catches
exactly the regression this issue is about, independent of hardware.
