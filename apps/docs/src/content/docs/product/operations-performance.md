---
title: Operations read performance
description: How the operator and staff operations reads, and the Customer's tracking read, perform under twenty simultaneous journeys on the verification population with the demo world loaded, with their query plans.
---

Issue #264 measures both operations reads (spec
[Operations monitoring](/MTGO/product/operations-monitoring-spec/), testing
decision "Performance", user stories 56 and 57): the staff read
`GET /partner/restaurants/{id}/operations` and the operator read
`GET /admin/operations`, for one Restaurant and for all Restaurants. The
measurement uses the agreed baseline, the **100-Customer, 500-Order**
[statement verification population](/MTGO/product/restaurant-statement-population/)
(ADR-0014), with the demo world loaded beside it. It demonstrates the
exercise dataset only, not production capacity or the assignment's growth
target.

## Running it

From `apps/backend`, on a local, disposable (`medusa_ci_*`) or staging
database that holds both seeds (`seed-statement-population.ts` and
`seed-demo-world.ts`), start the backend and run:

```bash
npx medusa exec ./src/scripts/check-operations-performance.ts
```

The script prints one JSON report on stdout: the population, the
environment and the timings. `MEDUSA_BACKEND_URL` names another backend (default
`http://localhost:9000`), and `OPERATIONS_PERFORMANCE_ROUNDS` sets the number
of timing rounds (default 5). Requests are signed with short-lived tokens made
with the backend's JWT secret, so no password is needed.

## Result, 28 November 2026

**Workload:** 20 simultaneous journeys x 5 rounds, after one unmeasured
warm-up journey. Each journey makes 3 reads: a Restaurant's figures as its
staff, the same Restaurant as an operator (`?restaurant_id=`) and all
Restaurants as an operator. The journeys rotate over the 27 Restaurants with
authorized staff. **Target:** 95% within 2000 ms.

**Population:** 508 Customers and 4,514 Orders over 35 Restaurants: the
100-Customer, 500-Order verification population plus the demo world.

**Environment:** the backend in `medusa develop` mode, as for the statement
measurement, on the dev container's PostgreSQL with Redis. Node v24.22.3,
Linux 6.6.87.2-microsoft-standard-WSL2, 12 x AMD Ryzen 7 PRO 6850U, 9 GB. The
partner app and the editor ran on the same machine. Measured at
2026-11-28T16:50:15Z.

| Read                    | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| ----------------------- | -------: | ---------: | -----: | -----: | -----: |
| partner: own Restaurant |      100 |     100.0% |    370 |    767 |    829 |
| admin: one Restaurant   |      100 |     100.0% |    395 |    485 |    550 |
| admin: all Restaurants  |      100 |     100.0% |    401 |    442 |    464 |
| **All reads**           |      300 |     100.0% |    390 |    555 |    829 |

**The target is met: every read completed within two seconds**, with no
failed read. A run a few minutes earlier gave the same 100% (p95 493 ms).

## Query plans

The plans below were captured on the measured population on 28 November
2026 by running every query of one Restaurant's read and one platform read
again under `EXPLAIN ANALYZE`. Each module aggregates its own records, and no
query joins another module's tables.

The script no longer touches the database connection (coding standard 5.1).
The plans are checked where the database may be used, in
`apps/backend/integration-tests/http/admin-operations.spec.ts`: the placement
and handover index checks from #261 and #262, and for #264 a check that every
count and average of the staff read can be served by an index, with
sequential scans ruled out.

- Every query ran in 1.3 ms or less.
- **One Restaurant:** placements, Orders per hour, placements per day and
  the Unfulfilled Orders use `IDX_order_operation_restaurant_id_state_placed_at_id`.
  Open Orders use `IDX_order_operation_restaurant_id_state`. Processing time
  uses `IDX_order_operation_delivery_ended_at`, and transit time uses
  `IDX_intended_delivery_restaurant_id_terminal_at_id`. Unassigned deliveries
  and attention use the delivery indexes.
- **All Restaurants:** placements use `IDX_order_operation_placed_at`. Both
  times use the delivery end-time indexes (`IDX_order_operation_delivery_ended_at`,
  `IDX_intended_delivery_delivered_terminal_at_id`), and the Customer rating
  uses `IDX_feedback_delivered_at`.
- The one sequential scan is on `refund_obligation`, for a single
  Restaurant's unresolved Full refunds. The table holds 323 rows. The scan
  keeps the 11 that are pending or failed, then joins each to its Order
  record by `IDX_order_operation_order_id_unique` (both tables belong to the
  Order-operation module), in 0.5 ms in total. The platform read uses
  `IDX_refund_obligation_status_created_at_id`. If refunds grow by orders of
  magnitude, this read is the first to revisit.

The time indexes come from #261 and #262. #264 adds none: one Restaurant's
reads are served by the existing composite indexes that begin with
`restaurant_id`.

## Droplet evidence

Measured on the staging Droplet on 5 December 2026 (#327), twenty
simultaneous journeys over staging's own data: the demo world and the
statement verification population, 33 Restaurants with authorized staff,
509 Customers and 4,472 Orders. The run used release `43191e01`, `STAGING_SPLIT_WORKER=false` (the finance
jobs share the backend process), on 1 shared vCPU (`DO-Regular`) with 2 GB,
and the commands in the
[staging runbook](/MTGO/quality/staging-deployment/#reporting-reads-performance-checks).

| Date       | Release    | Worker mode | Requests | Within 2 s | p50 ms | p95 ms | Max ms | Met |
| ---------- | ---------- | ----------- | -------: | ---------: | -----: | -----: | -----: | :-: |
| 2026‑12‑05 | `43191e01` | in process  |      300 |      69.0% |  1,534 |  3,597 |  3,730 | No  |

| Read                    | Requests | Failed | Within 2 s | p50 ms | p95 ms | Max ms |
| ----------------------- | -------: | -----: | ---------: | -----: | -----: | -----: |
| Partner: own Restaurant |      100 |      0 |      66.0% |  1,252 |  3,652 |  3,730 |
| Admin: one Restaurant   |      100 |      0 |      62.0% |  1,826 |  2,691 |  3,194 |
| Admin: all Restaurants  |      100 |      0 |      79.0% |  1,512 |  3,018 |  3,108 |

The target is missed on the Droplet, although it is met in CI and on the
devcontainer. Every read is slower, rather than one read standing out.
[#330](https://github.com/DannyShayH/MTGO/issues/330) profiled the reads and
cut their cost; see [below](#where-the-time-goes-and-the-fix-330).

### After #330

Measured on 6 December 2026 with release `9ba87f7d`, on the same Droplet with
529 Customers, 4,493 Orders and 33 Restaurants with authorized staff. The cold
runs started just after a backend restart; the warm ones after a full
unmeasured run of the check. No request failed.

| Worker mode | Backend | Requests | Within 2 s | p50 ms | p95 ms | Max ms | Met |
| ----------- | ------- | -------: | ---------: | -----: | -----: | -----: | :-: |
| in process  | warm    |      300 |     100.0% |    597 |  1,364 |  1,892 | Yes |
| in process  | warm    |      300 |     100.0% |    822 |  1,520 |  1,785 | Yes |
| own worker  | warm    |      300 |     100.0% |    626 |  1,587 |  1,882 | Yes |
| own worker  | warm    |      300 |      88.7% |    689 |  2,886 |  4,985 | No  |
| in process  | cold    |      300 |      88.7% |  1,079 |  3,164 |  5,831 | No  |
| own worker  | cold    |      300 |      93.3% |    693 |  2,515 |  3,747 | No  |

**The target is met on a warm backend in staging's own mode**
(`STAGING_SPLIT_WORKER=false`): every one of 600 reads within two seconds. By
read, those two runs:

| Read                    | Within 2 s | p95 ms, run 1 | p95 ms, run 2 | Max ms |
| ----------------------- | ---------: | ------------: | ------------: | -----: |
| Partner: own Restaurant |     100.0% |         1,742 |         1,381 |  1,892 |
| Admin: one Restaurant   |     100.0% |         1,364 |         1,784 |  1,785 |
| Admin: all Restaurants  |     100.0% |           639 |         1,000 |  1,249 |

- **It is missed just after a restart**, so after every deploy until the
  backend has served some requests.
- **The finance jobs stay in process.** Their own worker showed no reliable
  gain: one warm run met the target and the other missed it, for a reason the
  report does not show. It also left 577 MB of memory available and 824 MB in
  swap on the 2 GB Droplet.
- The margin is small: the slowest read took 1,892 ms.

## Where the time goes, and the fix (#330)

**Profile.** A CPU profile of the backend under the check, on one CPU, showed
a busy Node.js thread and no slow query. The time was spread over
building, sending and parsing many small queries, over the workflow engine
and over time zone formatting. So the cost of a read is how many queries and
workflow steps it takes, not how many rows it reads (the plans above ran in
1.3 ms or less on this population), and aggregating more in
the database would not have helped: every figure already was.

| Read                    | Figure queries before | After |
| ----------------------- | --------------------: | ----: |
| Partner: own Restaurant |                    17 |     7 |
| Admin: one Restaurant   |                    17 |    12 |
| Admin: all Restaurants  |                    20 |    13 |

**Fix.**

- The staff read no longer calculates the operator-only figures it then left
  out of its response.
- Figures over the same records come from one query: the last 24 hours'
  placements, cancellations, Orders per hour and Unfulfilled Orders; and each
  time measure's averages over 24 hours, seven days and the chosen range. The
  Customer rating reads only the experience ratings.
- The figures are read in one workflow step instead of a nested workflow of
  seven.
- Simultaneous operator requests for the same scope and range share one read
  while it runs, within the same five seconds. Nothing is cached, and `as_of` states the moment read.
- Copenhagen's UTC offset is looked up once per hour of time, not formatted
  for every date.

`admin-operations.spec.ts` pins the query counts, that the staff read touches
no operator-only table, and that only identical reads are shared.

**Local evidence, 6 December 2026.** The backend **pinned to one CPU**
(`taskset`), the check on another core, on the local demo world (35
Restaurants, 4,563 Orders) with Redis. PostgreSQL was not on that CPU. Before
and after ran alternately, three times each, after a warm-up; each run is
900 reads (15 rounds). The table gives the median of the three runs. "CPU" is
the backend's processor time per read, the steadiest of the figures.

| Version     | Finance jobs | CPU ms | p50 ms | p95 ms | Failed |
| ----------- | ------------ | -----: | -----: | -----: | -----: |
| Before #330 | in process   |   12.2 |    221 |    377 |      0 |
| After #330  | in process   |    6.7 |    124 |    279 |      0 |
| Before #330 | own worker   |   12.6 |    227 |    391 |      0 |
| After #330  | own worker   |    6.3 |    130 |    227 |      0 |

- **The read costs a little over half of what it did** (about 1.8 times less
  CPU).
- **The finance jobs are not the cause here.** Moving them out of the
  backend process (`MEDUSA_WORKER_MODE=server`, with another local backend running the jobs) changed the figures by no more
  than the runs differ among themselves. The Droplet may differ: there the
  worker would share the one vCPU.
- **The slowest reads gained less than the CPU figure.** With the jobs in
  process, as on the Droplet, the p95 fell 1.35 times (1.7 times with their
  own worker), and it varied more between runs than the CPU did.
- These are a fast laptop core's figures, so they show the size of the gain,
  not the Droplet's timings. Its p95 of 3,597 ms needs a gain of 1.8 times.
  The CPU gain is that large and the local p95 gain is not, so whether it
  would be enough was open until the check ran on
  [the Droplet](#after-330), where a warm backend meets the target.

## Tracking read with the Arrival estimate (#308)

With the `arrival_estimate` flag on, the Customer's tracking read
`GET /store/orders/:id/tracking` also reads the Restaurant's phase statistics
([Arrival estimates specification](/MTGO/product/arrival-estimates-spec/)),
at most once per five minutes for the same Restaurant and milestone time.

**Workload:** 20 simultaneous journeys x 5 rounds of 3 tracking reads, after
each Order was read once, over the 11 readable open as soon as possible
Orders of the local demo world (530 Customers, 4,994 Orders). Their
Restaurants each delivered 24 to 232 Orders in the last 30 days. **Target:**
95% within 2000 ms. The backend ran in `medusa develop` mode in the dev
container on 6 December 2026, with the flag off and then on, three runs
each on the same data (Node v24.22.3, WSL2, AMD Ryzen 7 PRO 6850U, 9 GB).

| Flag | Run | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| ---- | --: | -------: | ---------: | -----: | -----: | -----: |
| off  |   1 |      300 |     100.0% |    356 |    485 |    680 |
| off  |   2 |      300 |     100.0% |    346 |    476 |    614 |
| off  |   3 |      300 |     100.0% |    299 |    628 |    831 |
| on   |   1 |      300 |     100.0% |    415 |  1,070 |  1,584 |
| on   |   2 |      300 |     100.0% |    331 |    579 |    901 |
| on   |   3 |      300 |     100.0% |    318 |    456 |    588 |

**The target is met: every read succeeded within two seconds.** The first run
with the flag on was the slowest, and the next two are within the spread of
the runs with it off. These Orders have no recorded route duration, so their
estimate was `unavailable`; the statistics are read all the same.

The ready flow repeats the check: `customer-order-progress.spec.ts` times
twenty simultaneous journeys over estimated Orders with 500 delivered Orders
of history, and reports it as "Customer Order tracking with the Arrival
estimate". It has not been measured on the staging Droplet.
