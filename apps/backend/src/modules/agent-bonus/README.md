# Agent Bonus module

Registered as `agentBonus` (Feature #53, spec
[Sustainable agent bonuses](/MTGO/product/agent-bonuses-spec/)). Issue #238
adds it: each Copenhagen month is finalized once into one fixed Bonus month
and its Bonus awards. It owns only these finalized results. Delivered work,
pickup and handover stay in the Delivery module, agent ratings in the Feedback
module and commission, reversals and compensation in the Restaurant Finance
module's journal; this module never copies them as its own truth.

## Data model

| Model        | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BonusMonth` | One finalized month (`month` `YYYY-MM`, unique): `status` (`finalized`), `cut_off_at` (the run's start; only facts recorded before it count), `finalized_at` (when it actually committed), the funding inputs `commission`, `reversals` and `compensation`, `balance`, `pool` (null without a positive balance), `all_points`, `dkk_per_point` (exact pool ÷ all points, null without pool or points), `total_awarded` and `retained_remainder` |
| `BonusAward` | One Delivery agent's award for a finalized month (`month` and `agent_id` unique together): exact `points`, `delivery_count` and `amount`, rounded down to DKK 0.01 and possibly DKK 0.00 (never negative)                                                                                                                                                                                                                                       |

Amounts and points are exact decimals (`raw_*` holds the exact string).
`agent_id` is not linked, so an agent whose access ended keeps the award.

- **Finalized once.** `finalizeMonth` stores the month and all its awards in
  one transaction. A month already stored is returned unchanged
  (`already_finalized`), and the unique month in storage refuses a second
  insert from a run that raced past the workflow's lock.
- **No other write path.** The generated create, update, delete, soft-delete
  and restore methods refuse with `NOT_ALLOWED` and code
  `bonus_month_finalized`, and a database trigger refuses any `UPDATE` or
  `DELETE` on both tables with the message `bonus_month_finalized`, so no direct write changes or frees a finalized month. A
  later correction follows ADR-0014 as a separate, linked record.
- **DKK per point.** `dkk_per_point` keeps the division to 20 decimal places.
  An exact per-delivery explanation is `pool × points ÷ all_points`, from the
  stored `pool` and `all_points`, as `calculateBonusAmount` does.
- **Provisional months are never stored.** The agent's current-month
  estimate (#237) is calculated when read.

## Finalization

`src/workflows/agent-bonus/finalize.ts`: `finalizeAgentBonusesWorkflow` takes
the current time as input (`{ now }`). From 00:00 Copenhagen time on the 8th
(`monthDueForFinalization`) it finalizes the previous month under the lock
`agent-bonus:<month>` (across workers with Redis, else within the process; the unique month backs it either way); before the 8th it does nothing. `now` is the month's
cut-off: only Restaurant Finance journal entries with `posted_at` before it,
and Feedback with `created_at` before it, count. Deliveries count by the
handover time in the month, as in the provisional read. Both read through
`month-facts.ts`, so provisional and final figures use the same method. The
pure rules live in `calculation.ts`: `calculateBonusFunding` (20% of a
positive balance) and `calculateBonusAwards` (each agent's points share,
rounded down; a delivered Order fully refunded before finalization earns no
points, a rule that only takes effect once #49 and #52 refund delivered
Orders).

The job `finalize-agent-bonuses` runs it daily at 00:05 UTC (01:05 or 02:05 in
Copenhagen), whether or not the `agent_bonus` flag is on (ADR-0022), so
release timing never changes earned awards. A repeat, concurrent or
post-restart run returns the stored month. The result lists the months it
touched:

```json
{
  "finalized": [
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

Carried loss, catch-up of missed months oldest first, late facts moving to
the next month not yet finalized and #52 evidence warnings follow in #239.
Agents see finalized months in #240, and operators in the Admin page.
