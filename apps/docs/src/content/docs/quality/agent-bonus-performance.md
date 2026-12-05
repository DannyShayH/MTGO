---
title: Agent bonus performance
description: How the agent Bonus page and the Admin Agent bonuses page perform under twenty simultaneous journeys on the 100-Customer, 500-Order baseline, and how long one month's finalization takes.
---

Issue #243 measures the bonus reads and finalization (spec
[Sustainable agent bonuses](/MTGO/product/agent-bonuses-spec/), user story 43
and testing decision "Performance"). The reads calculate a month that is not
yet finalized from all of its deliveries, Feedback and #52 finance facts when
they are read, so their cost grows with the month. The measurement uses the
agreed baseline, the **100-Customer, 500-Order**
[statement verification population](/MTGO/product/restaurant-statement-population/)
(ADR-0014). It shows the exercise dataset only, not production capacity or
the assignment's growth target.

## Running it

From `apps/backend`, on a disposable (`medusa_ci_*`) or staging database
that holds `seed-statement-population.ts`, start the backend and run:

```bash
npx medusa exec ./src/scripts/check-bonus-population.ts
```

The script prints one JSON report: the workload, the reads before
finalization (only while a due month is not finalized), the finalization run,
the reads after it and the environment. `MEDUSA_BACKEND_URL` names another
backend (default `http://localhost:9000`), and `DEMO_BONUS_POPULATION_ROUNDS`
sets the number of timing rounds (default 5, as measured below). Requests are signed with
short-lived tokens made with the backend's JWT secret, so no password is
needed.

**The script finalizes for real.** It runs the daily job's workflow once with
the current time, as the scheduler does, and finalized months never change.
Run it only where the daily job would finalize those months anyway. It fails
when a month that is due is still not finalized after that one run.

## Workload

Each journey opens both pages as a person would:

- **Agent Bonus page:** `GET /partner/delivery-agent/me` and
  `GET /partner/delivery-agent/bonus`, as one of the population's five
  Delivery agents in turn.
- **Admin Agent bonuses page:** `GET /admin/agent-bonuses?limit=12` (the
  page's first page of months), then the current month and the previous
  month (`GET /admin/agent-bonuses/{month}`), as the population operator.

That is 5 reads per journey, 20 simultaneous journeys x 5 rounds = 500 timed
reads per phase, after one unmeasured warm-up journey. **Target:** 95% of
reads within 2000 ms.

The population on the measured databases, by Copenhagen month of handover:

| Month   | Delivered Orders | #52 journal entries | Feedback |
| ------- | ---------------: | ------------------: | -------: |
| 2026-09 |              179 |                 184 |        0 |
| 2026-10 |              204 |                 218 |        0 |
| 2026-11 |               53 |                  54 |        0 |

The population has no Feedback, because #235 seeds none. Each read still
looks up the Feedback of every delivered Order of the month it calculates.
A rating only changes a delivery's multiplier, not the work done.

Two phases are measured:

1. **Before finalization.** No month is finalized, so the Admin month list
   calculates September, October and November when read. This is the
   heaviest state: a fresh environment before its first job run, or a missed
   run. From the 1st to the 7th of every month, the previous month is still
   calculated when read in the same way.
2. **After finalization.** September and October are stored, and only
   November is calculated when read.

**Environment:** the backend in `medusa develop` mode (`DISABLE_MEDUSA_ADMIN=true`)
on a disposable loopback PostgreSQL database with Redis locking, Node
v24.22.3, Linux 6.18.58.1-microsoft-standard-WSL2, 4 x AMD Ryzen 5 5600H with
Radeon Graphics, 8 GB. The editor ran on the same machine.

## Result, 30 November 2026

### First measurement: target missed before finalization

On `medusa_ci_statement_population_fresh`, before reads shared their
calculation, measured at 2026-11-30T15:03:14Z:

| Read (before finalization) | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| -------------------------- | -------: | ---------: | -----: | -----: | -----: |
| agent: session             |      100 |     100.0% |     89 |    501 |   1292 |
| agent: Bonus page          |      100 |     100.0% |    456 |   1637 |   1794 |
| admin: month list          |      100 |      28.0% |   2348 |   3446 |   3649 |
| admin: current month       |      100 |      89.0% |   1257 |   2288 |   2578 |
| admin: previous month      |      100 |      80.0% |   1268 |   2147 |   2168 |
| **All reads**              |      500 |  **79.4%** |   1077 |   2706 |   3649 |

After finalization the same code met the target: 100.0% of 500 reads within
two seconds (p50 493 ms, p95 692 ms, max 817 ms).

Unloaded, one month is quick: September or October take about 80–100 ms,
mostly scoring about 200 deliveries. Under twenty journeys, though, twenty
month lists, details and estimates calculated the same three months side by
side, about 120 calculations a round. The month list, which calculates every
provisional month, waited longest.

### The change: simultaneous readers share a month's calculation

`readProvisionalBonusMonthFacts`
(`apps/backend/src/workflows/agent-bonus/month-facts.ts`) now gives the agent's
estimate and the Admin reads a month's facts through
`createCalculationSharing` (`apps/backend/src/lib/shared-calculation.ts`):

- With no calculation of the month running, a reader starts one.
- While one runs, every reader that arrives joins one queued calculation,
  which starts when the running one has finished.
- A reader therefore never gets a result that started before it asked. It
  sees every fact recorded before its request, as its own calculation would
  have.
- Nothing is kept after a calculation finishes, so this is not a cache and not a
  stored provisional snapshot. Each reader gets its own copy. The sharing is
  per backend process.

No money rule, access check or response changed. Unit tests cover the
sharing rules. An HTTP test in `admin-agent-bonuses.spec.ts` sends twenty
simultaneous journeys and checks that every read equals a read made alone,
and that a fact recorded afterwards counts in the next read at once.

### Measurement with the change: target met

On `medusa_ci_statement_population`, measured at 2026-11-30T15:10:00Z
(before) and 15:10:06Z (after). Finalization is permanent, so the first
database could not return to its state before finalization. This one is a
second copy of the same population, made by the same seed with the same anchor
date. It has the same months and counts, but it is a different database, so
compare its figures with the first measurement as two runs, not as one
database measured twice.

| Read (before finalization) | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| -------------------------- | -------: | ---------: | -----: | -----: | -----: |
| agent: session             |      100 |     100.0% |     92 |    352 |    972 |
| agent: Bonus page          |      100 |     100.0% |    133 |    994 |   1529 |
| admin: month list          |      100 |     100.0% |    766 |   1494 |   1554 |
| admin: current month       |      100 |     100.0% |    475 |    889 |   1657 |
| admin: previous month      |      100 |     100.0% |    497 |    738 |    770 |
| **All reads**              |      500 | **100.0%** |    431 |   1049 |   1657 |

| Read (after finalization) | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| ------------------------- | -------: | ---------: | -----: | -----: | -----: |
| agent: session            |      100 |     100.0% |     84 |    111 |    114 |
| agent: Bonus page         |      100 |     100.0% |    216 |    320 |    363 |
| admin: month list         |      100 |     100.0% |    261 |    315 |    338 |
| admin: current month      |      100 |     100.0% |    260 |    310 |    390 |
| admin: previous month     |      100 |     100.0% |    118 |    153 |    164 |
| **All reads**             |      500 | **100.0%** |    213 |    307 |    390 |

**The target is met in both states: every read completed within two
seconds**, with no failed read. The month list is still the slowest read,
with a p95 of 1.5 s in the heaviest state. **No stored provisional snapshot is
needed** (spec: "introduced only if these measurements require it").

### Finalization

One run of the daily job's workflow finalized both due months, oldest first,
with nothing left over. Each run was measured with no reads running at the
same time. Measured from outside, the workflow call took 410 ms and 477 ms
from start to finish. The durations come from the stored times: the run's
start is every month's `cut_off_at`, and each month took from the previous
commit to its own `finalized_at`.

| Database                               | Month   | Delivered Orders | Finalized in | Run total |
| -------------------------------------- | ------- | ---------------: | -----------: | --------: |
| `medusa_ci_statement_population_fresh` | 2026-09 |              179 |       137 ms |           |
|                                        | 2026-10 |              204 |       220 ms |    357 ms |
| `medusa_ci_statement_population`       | 2026-09 |              179 |       150 ms |           |
|                                        | 2026-10 |              204 |       217 ms |    367 ms |

**One month's finalization completes in a single job run**, in about a
quarter of a second, well within the run's 30-second lock wait and
120-second lock expiry. A normal run on the 8th finalizes one month, and
catching up after a missed run adds about the same per month.

The numbers come from development mode on a shared 4-core machine. They do
not establish production capacity or the assignment's growth target.

## Droplet evidence

Measured on the staging Droplet on 5 December 2026 (#327), on staging's own
data with the statement verification population seeded into it: 5 delivery
agents, and from September to December 2026 4,219 delivered Orders, 4,296
journal entries and 2,023 Feedback. The run used release `43191e01`, `STAGING_SPLIT_WORKER=false` (the finance
jobs share the backend process), on 1 shared vCPU (`DO-Regular`) with 2 GB,
and the commands in the
[staging runbook](/MTGO/quality/staging-deployment/#reporting-reads-performance-checks).

**Finalization.** September and October were already finalized by the daily
job's run at the 30 November cut-off, which took 5.6 s (2.5 s and 3.1 s).
The check's own run found nothing due (`already_finalized`, 62 ms), so the
reads were measured only after finalization.

| Date       | Release    | Worker mode | Requests | Within 2 s | p50 ms | p95 ms | Max ms | Met |
| ---------- | ---------- | ----------- | -------: | ---------: | -----: | -----: | -----: | :-: |
| 2026‑12‑05 | `43191e01` | in process  |      500 |      17.6% |  5,601 | 10,979 | 14,995 | No  |

| Read                  | Requests | Within 2 s | p50 ms | p95 ms | Max ms |
| --------------------- | -------: | ---------: | -----: | -----: | -----: |
| Agent: session        |      100 |      86.0% |    479 |  3,239 |  4,342 |
| Agent: Bonus page     |      100 |       2.0% |  4,027 |  6,102 |  7,220 |
| Admin: month list     |      100 |       0.0% |  8,213 | 11,802 | 13,255 |
| Admin: current month  |      100 |       0.0% |  5,998 |  9,206 |  9,827 |
| Admin: previous month |      100 |       0.0% |  8,782 | 13,240 | 14,995 |

None of the 500 requests failed, but the Admin pages take 6 to 13 seconds,
even for finalized months whose results are stored.
[#329](https://github.com/DannyShayH/MTGO/issues/329) follows up.
