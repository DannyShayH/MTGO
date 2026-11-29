# Define management measures independently from project flow metrics

Agreed on 11 November 2026 in the issue #10 domain review. Business reporting uses the measures below so that the same label does not silently change its population, period or endpoints. These describe MTOGO Orders, separately from the team's Kanban work-item and Feature measures.

- Open Orders are paid Orders that are neither delivered nor cancelled/failed.
- Orders in the last 24 hours are Orders placed in that rolling period, with cancellations shown separately.
- Average Orders per day is the count placed across the previous seven complete Copenhagen calendar days divided by seven, including days with zero Orders.
- Average processing time is placement to confirmed handover for Orders delivered during the last 24 hours.
- Unresolved payments/refunds and deliveries needing operator attention are shown separately.
- Missing history or timestamps is unavailable, with exclusions visible, rather than invented values.

MTOGO operators see the platform overview and Restaurant staff only their Restaurant's information. The period and eligible population must remain visible so a daily volume measure cannot be confused with elapsed processing time or an average of incomplete records.

## Revision: operations monitoring measures

Agreed on 27 November 2026 in Feature #54 discovery #257. The teacher's suggested business metrics extend the measures above without changing their definitions:

- Orders per hour counts placements in each of the last 24 Copenhagen clock hours; an empty hour is a real zero.
- Unfulfilled Orders (%) is the share of ended Orders placed in the last 24 hours that ended without handover, whether cancelled or with a failed Delivery. Orders still open are left out of both numbers, so recent Orders cannot flatter the rate.
- Delivery transit time is confirmed pickup to confirmed handover, shown next to Order processing time so the two cannot be confused.
- Unassigned deliveries counts Open Orders whose Delivery has no agent yet.
- Average Customer rating reuses the Feedback statistics from Feature #51 and is never calculated a second way.

Uncertain and delayed payment results are not recorded in the MVP, because #134 and #135 were closed as not planned. "Unresolved payments/refunds" therefore shows unresolved Full refunds only. On-time deliveries (%) is left out until an estimated or promised arrival time exists (Feature #56): measuring against escalation thresholds would turn them into promises.

## Revision: averages over longer ranges

Agreed on 28 November 2026 in #267, which widens Feature #54 on purpose (discovery Q24 had left trends beyond seven days out). Operators can look back over 30 days, 12 weeks or 12 months as well as the default seven days. Each range shows complete Copenhagen periods only, as the seven days do, and defines its average the same way:

- Average Orders per day over 30 days is the count placed across the previous 30 complete Copenhagen calendar days divided by 30. A day without Orders and a 23- or 25-hour day each count as one day.
- Average Orders per week is the count placed across the previous 12 complete ISO weeks divided by 12. A week runs from Monday 00:00 to the next Monday 00:00 Copenhagen time, so a week holding a clock change counts once, and ISO week 53 (28 December 2026 to 3 January 2027) is one week across the year end.
- Average Orders per month is the count placed across the previous 12 complete Copenhagen calendar months divided by 12. February and every other month each count as one.
- Order processing time and Delivery transit time per day, week or month use the same periods, selected by handover time. A period without handovers has no average and is never zero, and the average over the whole range keeps its exclusions visible.

The last 24 hours keep comparing with the previous seven days whatever range is chosen, so that comparison does not change meaning.

The reads still count live in the database through the existing time indexes, and the recorded upgrade path (hourly totals) is not needed yet. On a copy of the demo world holding two years of history (35,952 Orders), the 12-month placements used `IDX_order_operation_placed_at` (10 ms) and the 12-month processing times used `IDX_order_operation_delivery_ended_at` (23 ms). PostgreSQL chose a sequential scan for the 12-month transit times (30 ms), because those months hold half of the deliveries, and the delivered `terminal_at` index serves the same query when a sequential scan is ruled out. The whole 12-month operations read took 57 to 123 ms there, and 25 to 48 ms on the demo world itself, far within the 2-second target.

## Revision: Busy hours

Agreed on 29 November 2026 in #269. Busy hours answers what a usual week looks like, hour by hour, for staffing the kitchen and planning Delivery agents. #267 had left Orders per hour beyond 24 hours out.

- Busy hours is, for each weekday (Monday to Sunday) and Copenhagen clock hour (00:00 to 23:00), the Orders placed in that weekday and hour across the previous 4 complete ISO weeks (Monday 00:00 to Monday 00:00 Copenhagen time), divided by 4 and rounded to one decimal. The current week never counts.
- An hour without Orders is 0. Cancelled Orders stay in, as for placements.
- On the night the clocks go back, both 02:00 hours count into 02:00. On the night they go forward there is no 02:00, which counts as 0 for that week. Every average still divides by 4, so each weekday and hour means "on a usual week".
- The busiest hour is the weekday and hour with the most placements, the earlier in the week on a tie.

Operators see all Restaurants or the one they choose, and Restaurant staff see only their own Restaurant, with the same definition. The read counts live in one grouped query by Copenhagen ISO weekday and hour on `IDX_order_operation_placed_at`. On the local demo world (4,491 Orders, 1,356 of them in the four weeks), the query was an index-only scan taking 1.4 ms, or 10 ms for one Restaurant on its `restaurant_id, state, placed_at` index. The whole operations read with Busy hours took 31 to 34 ms warm (118 ms cold). Hourly totals stay unneeded.
