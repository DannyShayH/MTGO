# Agent Bonus module

Registered as `agentBonus` (Feature #53, spec
[Sustainable agent bonuses](/MTGO/product/agent-bonuses-spec/)). Issue #238
adds it: each Copenhagen month is finalized once into one fixed Bonus month
and its Bonus awards. It owns only these finalized results. Delivered work,
pickup and handover stay in the Delivery module, agent ratings in the Feedback
module and commission, reversals and compensation in the Restaurant Finance
module's journal; this module never copies them as its own truth.

## Data model

| Model           | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BonusMonth`    | One finalized month (`month` `YYYY-MM`, unique): `status` (`finalized`), `cut_off_at` (the run's start; only facts recorded before it count), `finalized_at` (when it actually committed), the funding inputs `commission`, `reversals`, `compensation` and `carried_loss_in`, `balance`, `pool` (null without a positive balance), `all_points`, `dkk_per_point` (exact pool ÷ all points, null without pool or points), `total_awarded`, `retained_remainder`, `carried_loss_out` and `evidence_warning` (JSON, null when the #52 evidence was complete) |
| `BonusAward`    | One Delivery agent's award for a finalized month (`month` and `agent_id` unique together): exact `points`, `delivery_count` and `amount`, rounded down to DKK 0.01 and possibly DKK 0.00 (never negative)                                                                                                                                                                                                                                                                                                                                                  |
| `BonusDelivery` | One delivered Order an award counts (`month` and `delivery_id` unique together): `agent_id`, `delivery_id`, `order_reference`, `handover_at`, `picked_up_at`, the exact `food_value` excluding VAT, `time_bonus`, `rating_bonus` and exact `points`, as finalization scored them. An award's `delivery_count` is the number of these                                                                                                                                                                                                                       |

Amounts and points are exact decimals (`raw_*` holds the exact string).
`agent_id` is not linked, so an agent whose access ended keeps the award.

- **Finalized once.** `finalizeMonth` stores the month, all its awards and the
  deliveries each counts in one transaction. A month already stored is returned unchanged
  (`already_finalized`), and the unique month in storage refuses a second
  insert from a run that raced past the workflow's lock.
- **No other write path.** The generated create, update, delete, soft-delete
  and restore methods refuse with `NOT_ALLOWED` and code
  `bonus_month_finalized`, and a database trigger refuses any `UPDATE` or
  `DELETE` on all three tables with the message `bonus_month_finalized`, so no direct write changes or frees a finalized month. A
  later correction follows ADR-0014 as a separate, linked record.
- **DKK per point.** `dkk_per_point` keeps the division to 20 decimal places.
  A finalized delivery's amount is its points × the stored `dkk_per_point`,
  rounded down to DKK 0.01 (`calculateFinalizedDeliveryAmount`), so it never
  changes; the award stays the authoritative amount.
- **Provisional months are never stored.** The agent's current-month
  estimate (#237) is calculated when read.

## Finalization

`src/workflows/agent-bonus/finalize.ts`: `finalizeAgentBonusesWorkflow` takes
the current time as input (`{ now }`). It finalizes every month whose 8th has
passed at 00:00 Copenhagen time (`latestMonthDueForFinalization`), oldest
first, each under the lock `agent-bonus:<month>` (across workers with Redis,
else within the process; the unique month backs it either way). It starts
from the latest stored month, returned as `already_finalized`, or in a fresh
environment from the first bonus month: the earliest month with a #52 journal
fact recorded before `now`. Earlier months are never finalized. A missed day,
a restart or a new environment therefore catches up on the next run.

Under its lock, a month waits for the month before it. When that month is
not stored although an earlier month or #52 journal fact exists, or was
finalized with a later cut-off than this run's, the run stops there and
leaves it to the run that finalized the earlier month. A concurrent run that
started from another month, or earlier, therefore never skips a Carried loss
or counts a late fact twice.

`now` is each month's cut-off: only Restaurant Finance journal entries with
`posted_at` before it, and Feedback with `created_at` before it, count.
Deliveries count by the handover time in the month, as in the provisional
read. Both read through `month-facts.ts`, so provisional and final figures
use the same method. The pure rules live in `calculation.ts`:
`calculateBonusFunding` (20% of a positive balance, and the Carried loss out)
and `calculateBonusAwards` (each agent's points share, rounded down; a
delivered Order fully refunded before finalization earns no points, a rule
that only takes effect once #49 and #52 refund delivered Orders).

- **Carried loss.** The balance is commission − reversals − compensation −
  the Carried loss in, which is the previous month's `carried_loss_out`, or
  zero for the first bonus month. A negative balance gives no pool and its
  amount is the month's `carried_loss_out`; a zero or positive balance
  carries nothing. January with DKK 100 commission and DKK 300 compensation
  carries 200; February with 1,000 and 300 then has a balance of 500 and a
  pool of 100.
- **Late facts.** A journal entry counts in its `original_month` when that
  month was not finalized when the entry was posted. Otherwise it counts in
  the earliest month not yet finalized: the month whose previous month's
  cut-off it was posted on or after. A January compensation posted on
  5 February reduces January; posted on 9 February, after January was
  finalized on the 8th, it reduces February. A finalized month never changes.
- **Evidence warning.** A month whose #52 evidence was incomplete at its
  cut-off still finalizes on schedule and stores the warning
  (`evidence-warning.ts`): each standing finance problem of the month's
  sources by code, judged as the Restaurant statements do (a source
  recognized before the cut-off no longer counts, except a conflict), and
  `recognition_pending` for delivered Orders finance had not accounted for.

  ```json
  {
    "problems": [
      { "code": "missing_terms_evidence", "count": 2 },
      { "code": "recognition_pending", "count": 1 }
    ]
  }
  ```

The provisional current-month estimate (#237) uses the same rules: once the
previous month is finalized, its Carried loss out and the facts recorded
since its cut-off count in the current month. Until then (the 1st to the 7th)
they still belong to the previous month, and the estimate uses no Carried
loss.

The job `finalize-agent-bonuses` runs it daily at 00:05 UTC (01:05 or 02:05 in
Copenhagen), whether or not the `agent_bonus` flag is on (ADR-0022), so
release timing never changes earned awards. A repeat, concurrent or
post-restart run returns the stored months. The result lists the months it
touched, oldest first:

```json
{
  "finalized": [
    {
      "outcome": "already_finalized",
      "id": "bmonth_122",
      "month": "2026-09",
      "cut_off_at": "2026-10-08T00:05:00.000Z",
      "finalized_at": "2026-10-08T00:05:01.000Z"
    },
    {
      "outcome": "finalized",
      "id": "bmonth_123",
      "month": "2026-10",
      "cut_off_at": "2026-11-08T00:05:00.000Z",
      "finalized_at": "2026-11-08T00:05:01.000Z"
    }
  ]
}
```

Months finalized before #239 stored no Carried loss; its migration gives them
a Carried loss in of zero, as they were calculated, and a Carried loss out
from their stored balance. It fills only these new columns and changes no
stored figure. Catch-up continues from the latest stored month, so months
before one that #238 finalized are never finalized.

Agents see their finalized months and this year's total of final awards on
the partner Bonus page (#240, `GET /partner/delivery-agent/bonus`, see the
[Delivery module](../delivery/README.md)). Its per-delivery explanation reads
the month's stored `BonusDelivery` rows and prices each at the stored
`dkk_per_point`, so it and the award's `delivery_count` never change or
differ. Months finalized before those rows were stored have none; their
explanation still scores the agent's deliveries again with the Feedback
recorded before the month's `cut_off_at`.
Operators see every month on the read-only **Agent bonuses** Admin page
(#241, `GET /admin/agent-bonuses` and `GET /admin/agent-bonuses/{month}`, see
the [API routes](../../api/README.md)): a finalized month exactly as stored,
with its awards, and the months not yet finalized calculated when read, with
the same rules as the agent's estimate. Nothing there writes.

Both reads calculate a month not yet finalized through
`readProvisionalBonusMonthFacts`. Readers of the same month at about the same
time share one calculation, which starts after each of them asked, so each
still sees every fact recorded before its request. Nothing is kept once the
calculation finishes (#243). On the 100-Customer, 500-Order baseline, every
read completed within two seconds under twenty simultaneous journeys, and one
job run finalized each month in about 0.2 seconds. See
[Agent bonus performance](/MTGO/quality/agent-bonus-performance/), measured
with `src/scripts/check-bonus-population.ts`.

The demo world seed (#242) finalizes a storm month with a Carried loss and the
month that earns it back, next to the provisional month; see
[Demonstrating agent bonuses](/MTGO/product/agent-bonuses-demo/).
