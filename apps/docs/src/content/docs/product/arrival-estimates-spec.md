---
title: Arrival estimates specification
description: Specification for Feature 56, synthesized from its Feature grill on 3 December 2026.
---

## Problem Statement

A Customer following an as soon as possible Order sees what has happened (accepted, preparing, ready, picked up, the Delivery agent's location) and has to guess when the food will arrive. Nothing in the platform predicts arrival. The only time a Customer sees is a Scheduled Order's Requested delivery time, which is a request, not an estimate.

## Solution

The Order page shows an **Arrival estimate**: a window such as "Estimated arrival 18:35–18:50", on a separate line beside the timeline, never as a timeline step. It is calculated when the Customer's tracking read is made, from the Order's recorded milestones, the Restaurant's phase times and the trip's cycling route duration. It moves only when a milestone is recorded, and an open page picks up the move through the existing tracking feed. When the window passes without recorded arrival, the page says "Taking longer than estimated" and shows no new time until the next milestone gives a fresh window.

The estimate is never a promise. It is never stored, notified, measured or used for attention or alerts, and existing escalation thresholds do not become arrival promises. Everything Customers see sits behind a backend-owned, default-off `arrival_estimate` Feature flag (ADR-0022). No new ADR is needed.

The Feature is delivered in five work items: the route duration (#306), the platform-default estimate (#307), the Restaurant-history basis (#308), the late status (#309) and the demo world (#310).

## User Stories

### Customers: seeing an estimate

1. As a Customer, I want to see when my as soon as possible Order is expected to arrive, so that I can plan for the food.
2. As a Customer, I want the estimate as a window rather than a single minute, so that it does not pretend to more precision than it has.
3. As a Customer, I want the window's times on the Copenhagen clock, correct across summer-time changes, so that 18:35 means 18:35 local time.
4. As a Customer, I want the window's times on whole five minutes, so that it is easy to read.
5. As a Customer, I want the window at least ten minutes wide, so that a normal delay does not make it wrong.
6. As a Customer, I want the estimate on its own line beside the timeline, so that I can tell it from what has actually happened.
7. As a Customer, I want the estimate never shown as a timeline step, so that a step always means a recorded fact.
8. As a Customer, I want the estimate in the timeline's language, Danish or English, so that the page reads as one.
9. As a Customer, I want an estimate from the moment the Restaurant accepts my Order, so that I can plan as early as possible.
10. As a Customer, I want no estimate before acceptance, so that I am not given a time for an Order the Restaurant may still reject.
11. As a Customer, I want a Scheduled Order to keep only its Requested delivery line, so that two different times never compete.
12. As a Customer, I want the estimate gone once the Delivery agent records arrival, so that I am not told about an arrival that has happened.
13. As a Customer, I want no estimate after cancellation or a failed Delivery, so that the page never suggests food is still coming.
14. As a Customer, I want "No arrival estimate available right now" when the trip's route duration is unknown, so that I know an estimate is missing rather than forgotten.
15. As a Customer, I want the timeline to keep working without an estimate, so that a missing route duration never hides my Order's progress.
16. As a Customer, I want the delivery map unchanged, so that the agent's location stays a measured fact.
17. As a Customer, I want only my own Order's estimate shown to me, so that nobody else learns when my food arrives.
18. As a Customer, I want the estimate to reflect my Restaurant's own recent pace when it has enough history, so that a fast kitchen is not shown as slow, nor a slow one as fast.

### Customers: updates

19. As a Customer, I want the window to move when a milestone is recorded, so that it reflects the Order's real progress.
20. As a Customer, I want an open page to show the moved window without a reload, so that I can leave the page open.
21. As a Customer, I want the page to say "Taking longer than estimated" once the window passes without recorded arrival, so that I am not shown a time that has gone by.
22. As a Customer, I want no new time invented when the window passes, so that the page never guesses.
23. As a Customer, I want an open page to switch to "Taking longer than estimated" by itself, even if my device's clock is wrong, so that I do not have to refresh.
24. As a Customer, I want the next recorded milestone to give a fresh window after a late one, so that the estimate recovers when the Order moves.

### How the estimate is calculated

25. As a Customer, I want the estimate to start from the latest recorded of acceptance, preparation started, ready and picked up, so that it uses the most recent fact.
26. As a Customer, I want the remaining phases added from that milestone, so that finished phases are not counted again.
27. As a Customer, I want the trip's cycling route duration added, so that the distance to me counts.
28. As a Customer, I want 3 minutes to preparation start, 12 minutes of preparation and 10 minutes from ready to pickup used when no better figures exist, so that every Order can have an estimate.
29. As a Customer, I want the lower bound rounded down and the upper bound up, so that the window never narrows by rounding.
30. As a Customer, I want a window too narrow after rounding widened by moving its upper bound, so that the earliest time stays what the facts give.
31. As a Customer, I want the ten-minute minimum kept after pickup too, when only the trip remains, so that the last window is as honest as the first.
32. As a Customer, I want the window to stay put between milestones, so that it does not drift as time passes.
33. As a Customer, I want the route duration measured once after acceptance and never recalculated, so that the window does not jump with traffic estimates.
34. As a Customer, I want the estimate's basis named in the read (`platform_defaults` or `restaurant_history`), so that support can tell where a window came from.

### Never a promise

35. As an MTOGO operator, I want the estimate never stored, so that nobody later treats it as a commitment.
36. As an MTOGO operator, I want no notification about the estimate, so that Customers are not sent times that may change.
37. As an MTOGO operator, I want the estimate kept out of operations measures, attention and alerts, so that escalation thresholds stay as agreed and never become arrival promises.
38. As a Restaurant staff member or Delivery agent, I want to see no Customer estimate in my app, so that I am not measured against it.

### Release

39. As an MTOGO operator, I want the estimate behind a default-off `arrival_estimate` flag, so that it is released only when we choose.
40. As an MTOGO operator, I want the tracking read and its change token unchanged with the flag off, so that switching it off restores today's behaviour exactly.
41. As an MTOGO operator, I want to switch it on in staging with only the Droplet `.env` and a backend restart, so that no new build is needed.
42. As a team member, I want the demo world to show a history-based and a default-based estimate, so that the week 49 demo shows both.
43. As an MTOGO operator, I want the tracking read to stay within the shared performance baseline with the flag on, so that the estimate does not slow the Order page.

## Implementation Decisions

### 1. The rule

A pure module next to the tracking read, `apps/backend/src/workflows/order-operations/arrival-estimate.ts`, takes the Order's and the intended Delivery's recorded facts, `now` and a basis:

- **Anchor:** the latest recorded of acceptance, preparation started, ready and picked up, by milestone order. A skipped milestone (for example no recorded ready before pickup) is simply not the anchor.
- **Window:** the anchor plus the remaining phases of the basis plus the route duration. The lower bound uses the basis's earliest phase times and rounds down to five minutes; the upper bound uses its latest phase times and rounds up. A window narrower than ten minutes is widened by moving the upper bound in five-minute steps, until it is ten minutes wide both in elapsed time and on the Copenhagen clock. On the night clocks go back, 02:55 CEST to 02:05 CET is ten minutes but reads backwards, so it becomes 02:55 to 03:05 CET. Copenhagen's offsets from UTC are whole hours, so five-minute steps of UTC are five-minute steps of the Copenhagen clock on both sides of a daylight-saving change.
- **Status:** `estimated` with `earliest` and `latest`; `unavailable` with no times when the trip has no route duration; `null` (no line) before acceptance, for a Scheduled Order, after recorded arrival, after cancellation and after any terminal Delivery outcome. #309 adds `late`, with the same times, once `now` is after `latest` without recorded arrival.
- The window depends only on recorded facts, so it moves only when a milestone is recorded.

### 2. Phase times and basis

- `platform_defaults`: 3 minutes to preparation start, 12 minutes of preparation and 10 minutes from ready to pickup, the same for both bounds.
- `restaurant_history` (#308): with five or more of the Restaurant's as soon as possible Orders delivered in the last 30 days, the lower bound uses each phase's median and the upper bound its 80th percentile. With fewer, the platform defaults are used. The five are counted over all the Restaurant's qualifying Orders; a single phase that fewer than five of them recorded (staff skipped a milestone) keeps its platform default in both bounds. The route duration counts the same in both bounds.

### 3. Reading the statistics

- The Restaurant's phase statistics are computed in one SQL statement in the order-operation service (#308), over the Order operation record's phase times, with a partial index on `(restaurant_id, delivery_ended_at)` for delivered Orders.
- The tracking read reruns every 2 seconds per open page, so the statistics are kept in the process for five minutes, per Restaurant and the five minutes its Orders' milestones fall in. The estimate itself is never stored.
- The 30 days end at the Order's latest milestone, rounded down to five minutes, not at the time of the read. An Order the Restaurant delivers meanwhile therefore does not move an open window. The one exception is rare: a handover or pickup from before that time that is copied to the Order record late, after a failed copy, can still change the statistics.

### 4. Route duration

- The trip's cycling route duration is recorded on the intended Delivery as `trip_duration_s`, from the same provider call that already measures the distance at acceptance (#306), and never recalculated. Measuring it is not behind the flag, so staging collects durations before the estimate is switched on. Deliveries measured earlier keep no duration and are not backfilled.

### 5. The tracking read

- With the flag on, `GET /store/orders/:id/tracking` adds `progress.arrival_estimate`: `{ status, earliest, latest, basis }` or `null`. It reads `arrived_at` and `trip_duration_s` from the intended Delivery.
- The estimate is part of the tracked object before its change token is taken, so a milestone that moves the window changes the token, and the tracking feed tells an open page to reread.
- With the flag off the field is absent, so the read and its change token are byte-for-byte as before. The progress read `GET /store/orders/:id/progress` never carries an estimate.

### 6. The Order page

- One line beside the timeline in the timeline's language from `packages/i18n`: "Forventet ankomst 18:35–18:50" / "Estimated arrival 18:35–18:50", "Intet ankomstestimat lige nu" / "No arrival estimate available right now", and (#309) "Det tager længere end forventet" / "Taking longer than estimated". Times are hours and minutes on the Copenhagen clock, written with a colon in both languages as the agreed copy has them.
- The line stands above the timeline's steps, right under the Order's status, with the window as the largest text of the card (#308), so a Customer sees it without scrolling. It looks alive only where something is: a dot pulses while the page receives live updates, and a window that moves on an open page swaps in under a wash of colour that fades. The times never count or drift between milestones. With reduced motion only the colour remains.
- A late window is detected on the page from the read's server time plus elapsed time, as the location age already is, so a wrong device clock does not matter (#309).
- The delivery map and the timeline's steps are unchanged.

### 7. Demo world

- One demo Restaurant, the newcomer Dosa Darbar, is planned without any history, so its new Orders show a default-based estimate, while the prime Restaurant Scarpetta shows a history-based one (#310). A separate newcomer, instead of cutting an existing Restaurant's last 30 days, keeps the other Restaurants' figures as they were: reruns keep Orders in finalized Bonus months, so a cut would not hold. Staging needs `ORS_API_KEY` for any new Order to get a route duration.

### 8. Feature flag

- `arrival_estimate` (`MTOGO_FF_ARRIVAL_ESTIMATE`), default off, in `apps/backend/src/feature-flags/`, passed through `deploy/staging/compose.yaml` and documented in both `.env` templates.

## Testing Decisions

- The rule is unit-tested at its interface: each anchor, rounding and widening, every `null` case, `unavailable` without a route duration, and windows across 25 October 2026 and 28 March 2027.
- The tracking read is tested over HTTP in `customer-order-progress.spec.ts`: flag off (no field, unchanged change token) and on (a window that moves with a milestone, unavailable, not shown, another Customer refused).
- The Danish and English lines are unit-tested in `packages/i18n`.
- #308 records the tracking read's timing with the flag on against the shared baseline.

## Out of Scope

- Estimates for Restaurant staff, Delivery agents or MTOGO operators.
- Notifications, e-mails or push messages about the estimate.
- Recalculating the route with live traffic or the agent's location.
- Any arrival promise, compensation or escalation tied to the estimate.

## Further Notes

- Glossary: **Arrival estimate**.
- Related: Feature #189 (a Scheduled Order shows its Requested delivery time and never an estimate), Feature #50 (timeline), #164 (recorded arrival), #191 (trip measurement), #215 (tracking feed).
