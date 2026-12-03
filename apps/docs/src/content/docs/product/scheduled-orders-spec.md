---
title: Scheduled Orders specification
description: Specification for Feature 189, synthesized from its Feature grill on 2 December 2026.
---

## Problem Statement

Every Order is placed for delivery as soon as possible. A Customer who wants dinner at 18:30 has to remember to come back and order at the right moment, guess how long the Restaurant and delivery will take, and may then find the Restaurant closed or busy. Restaurant staff only learn about that demand when the Order arrives, with no chance to plan for it.

## Solution

At checkout a Customer can keep the default, **as soon as possible**, or choose a **Requested delivery time** later the same Copenhagen day, on a quarter-hour at least 60 minutes from now and inside one of the Restaurant's opening-hours periods. The Order becomes a **Scheduled Order**. It costs the same and is paid, placed, accepted or rejected within five minutes, and cancellable before acceptance, exactly like an as soon as possible Order. Placement checks the chosen time again and refuses it if it has gone stale.

The Customer sees "Requested delivery: today 18:30" on the confirmation and the Order page. Restaurant staff see the requested time in the queue, which sorts Scheduled Orders by it, and in Order details, and decide themselves when to start preparing. Delivery agents can claim the Delivery from its **Release time**, 45 minutes before the requested time, and the usual claim window runs from then. Operations measures leave Scheduled Orders out of Order processing time and count them as an exclusion. Everything sits behind a default-off `scheduled_delivery` flag that gates only the choice at checkout.

The requested time is a request, never a promise or an arrival estimate: the Order timeline's recorded milestones stay authoritative. The rules are recorded in [ADR-0024](/MTGO/architecture/decisions/0024-scheduled-orders-accepted-at-placement-and-released-before-the-requested-time/).

## User Stories

### Customers: choosing a time

1. As a Customer, I want checkout to offer "As soon as possible" by default, so that ordering for now is exactly as quick as before.
2. As a Customer, I want to choose "Later today" and pick a time, so that the food arrives when I want to eat.
3. As a Customer, I want the times offered on quarter-hours, such as 18:00, 18:15 and 18:30, so that the choice is short and readable.
4. As a Customer, I want the earliest offered time to be at least an hour away, so that I am not offered a time the Restaurant cannot meet.
5. As a Customer, I want only times inside the Restaurant's opening hours later today, including a later period after a break, so that I never request a time the Restaurant is shut.
6. As a Customer, I want the Restaurant's closing time to be offered as a choice, so that I can order for the end of the evening as I could with as soon as possible.
7. As a Customer, I want no time after midnight offered, so that "today" means today.
8. As a Customer, I want only as soon as possible offered when the Restaurant has no opening hours or no time later today qualifies, so that I am never shown an empty list.
9. As a Customer, I want times shown on the Copenhagen clock, correct across summer-time changes, so that 18:30 means 18:30 local time every day of the year.
10. As a Customer, I want an ambiguous time in the repeated autumn hour never offered, so that my request cannot mean two moments.
11. As a Customer, I want to review the chosen time with my address and contact details before payment, so that I confirm everything at once.
12. As a Customer, I want to switch back to as soon as possible before paying, so that I can change my mind.
13. As a Customer, I want a Scheduled Order to cost the same as an as soon as possible Order, so that ordering ahead is never penalised.
14. As a Customer, I want checkout in Danish and English, so that I can order in the language I chose.

### Customers: placement and after

15. As a Customer, I want placement refused with a clear reason when my chosen time no longer qualifies, for example because time passed or the Restaurant closed, so that I am never charged for a time that cannot work.
16. As a Customer, I want to pick a new time or switch to as soon as possible after such a refusal without re-entering my details, so that recovery is quick.
17. As a Customer, I want my Order confirmation to show "Requested delivery: today 18:30", so that I know what I asked for.
18. As a Customer, I want my Order page to show the same requested time for as long as I can see the Order, so that I can check it later.
19. As a Customer, I want the requested time never described as an arrival time, so that I am not misled about a promise MTOGO did not make.
20. As a Customer, I want the Order timeline to keep showing the recorded progress exactly as today, so that I can trust what actually happened.
21. As a Customer, I want to cancel a Scheduled Order before the Restaurant accepts, exactly as for any Order, so that I keep the same safety net.
22. As a Customer, I want a Scheduled Order the Restaurant does not accept within five minutes cancelled and fully refunded, as today, so that I know quickly whether my dinner is confirmed.
23. As a Customer, I want my requested time to stay unchanged after placement, so that the Restaurant and I agree on one time.

### Restaurant staff

24. As Restaurant staff, I want a Scheduled Order to arrive for acceptance with the usual alert, so that I can accept or reject it within five minutes.
25. As Restaurant staff, I want the requested time shown on the Order in the queue before I accept, so that I can decide whether we can make it.
26. As Restaurant staff, I want accepting to mean we commit to the requested time, so that the Customer can rely on it.
27. As Restaurant staff, I want Scheduled Orders sorted by requested time in the queue, so that I can see what is due next.
28. As Restaurant staff, I want the requested time in Order details, so that I can plan when to start preparing.
29. As Restaurant staff, I want to start preparation whenever I choose, so that the system does not second-guess my kitchen.
30. As Restaurant staff, I want accepted Scheduled Orders still delivered when I close by hand later, so that closing stops only new Orders.
31. As Restaurant staff, I want as soon as possible Orders to look and behave exactly as before, so that my routine does not change.
32. As Restaurant staff, I want the requested time in Danish and English, so that I can work in the language I chose.

### Delivery agents

33. As a Delivery agent, I want a Scheduled Order's Delivery to appear on my available list only from its Release time, so that I am not tied up hours before it is needed.
34. As a Delivery agent, I want to see the requested time on the available list and on my active Delivery, so that I know what the Customer asked for.
35. As a Delivery agent, I want claiming a Scheduled Order's Delivery to follow the same area and one-active-Delivery rules, so that nothing new to learn.

### MTOGO operators

36. As an MTOGO operator, I want a Scheduled Order's Delivery cancelled as unassigned only if nobody claims it within the claim window after its Release time, so that it is not cancelled long before it is due.
37. As an MTOGO operator, I want attention for unassigned and uncollected Deliveries to run from the Release time, so that every Scheduled Order is not flagged hours early.
38. As an MTOGO operator, I want the requested time shown on the Order in Admin, so that I can answer a Customer's question.
39. As an MTOGO operator, I want Order processing time to leave Scheduled Orders out and show how many were left out, so that the measure stays honest.
40. As an MTOGO operator, I want the Restaurant staff view of operations measures to follow the same exclusion, so that both views agree.

### Release and evidence

41. As the team, I want the Feature behind a default-off `scheduled_delivery` flag, so that it can be released in staging with a configuration change and a restart.
42. As the team, I want checkout to offer only as soon as possible when the flag is off, so that nothing changes for Customers or Restaurant staff.
43. As the team, I want Scheduled Orders already placed to keep their requested time and Release time when the flag is turned off, so that a flag never changes recorded facts.
44. As the team, I want every agreed rule traced to an automated test, so that the Feature can be accepted on evidence.

## Implementation Decisions

### 1. Ownership and reuse

- No new module. The requested time is an Order fact owned where the other kitchen facts are: the Order operation record frozen at paid placement. The Release time belongs to the intended Delivery, beside its claim deadline.
- The checkout review, placement validation, acceptance, recovery job, claim rules, attention rules and operations measures are extended, not replaced. As soon as possible Orders take every existing path unchanged.

### 2. The scheduled-delivery rule

One new pure module, next to the opening-hours schedule rule and reusing it and the Copenhagen time helpers, holds every time rule with `now` as an argument:

- **Offered times:** quarter-hour Copenhagen local times on the same Copenhagen date as `now`, at or after the first quarter-hour at least 60 minutes from `now`, that lie inside an opening-hours period (opening exclusive, closing inclusive). Periods running past midnight contribute only times before midnight. Local times that do not exist (spring) or occur twice (autumn) are left out. A Restaurant without opening hours offers none.
- **Qualifies:** a requested instant qualifies when it is one of the offered times at `now` and the Restaurant is receiving new Orders.
- **Release time:** the later of acceptance and the requested time minus 45 minutes; acceptance when there is no requested time.
- The constants (60-minute lead, 15-minute grid, 45-minute release) are platform-wide and fixed.

### 3. Data model

- The Order operation record gains a nullable `requested_delivery_at` (instant), set once at paid placement and never changed. Null means as soon as possible.
- The intended Delivery gains `release_at`, set at acceptance from the rule. `claim_deadline` becomes `release_at` plus the existing claim window. Existing rows are migrated with `release_at = accepted_at`.
- The unassigned and assigned-without-pickup attention deadlines use `release_at` as their origin instead of `accepted_at`. For as soon as possible Orders the values are identical.

### 4. Checkout and placement

- `GET /store/carts/:id/delivery-times` returns the offered times for the basket's Restaurant at the server's `now`, as instants with their Copenhagen local labels, plus the server time. It answers `404` with the flag off, and an empty list when nothing qualifies.
- The reviewed checkout gains an optional requested delivery time, which raises its version. The storefront and the backend validators both accept the new version; the old version still means as soon as possible.
- The placement validate hook, where a closed Restaurant is already refused, checks a requested time against the rule at placement time and refuses with a new basket refusal code `requested_delivery_time_unavailable`. Nothing is placed or charged. With the flag off a requested time is refused the same way.
- Placement copies the requested time onto the Order operation record.

### 5. Claiming and recovery

- The available-Deliveries read shows a Delivery only once `release_at` is at or before `now`, and still only while `claim_deadline` is after `now`. Claiming refuses a Delivery before its Release time.
- The recovery job's unassigned-timeout sweep is unchanged in shape: it reads `claim_deadline`, which now runs from the Release time.
- The acceptance-timeout sweep and Customer cancellation are unchanged.

### 6. Reads and apps

- The store Order read and progress add `requested_delivery_at`. The storefront confirmation and Order page show it as "Ønsket levering: i dag kl. 18:30" / "Requested delivery: today 18:30", never as an arrival time. The timeline's milestones are unchanged.
- The partner queue and Order details add `requested_delivery_at`. The queue's In progress view lists as soon as possible Orders first, oldest placement first as before, then Scheduled Orders by Requested delivery time (#302). Awaiting still sorts by acceptance deadline and history is unchanged, so as soon as possible Orders keep their order among themselves in every view. A sort by an effective time, `coalesce(requested_delivery_at, placed_at)`, was set aside because the Order operation list read takes no raw order expression. The available list and active Delivery add the requested time for Delivery agents.
- The Admin Order view shows the requested time, in English.
- All Danish and English text comes from `packages/i18n`.

### 7. Operations measures

- Order processing time gains the exclusion reason `scheduled_order`, counted like the existing exclusions, in the Admin and Restaurant staff views. Delivery transit time is unchanged.

### 8. Feature flag

- A new flag `scheduled_delivery` with `MTOGO_FF_SCHEDULED_DELIVERY`, default off, like the existing flags, passed through the staging Compose file and documented in both `.env` templates. Off: the delivery-times route answers `404`, placement refuses a requested time, and the storefront offers only as soon as possible. Release times, claim deadlines, reads, attention and measures keep working for Scheduled Orders already placed.

## Testing Decisions

- Good tests check external behaviour: which times a Customer is offered, what placement accepts or refuses, what each actor sees, when a Delivery becomes claimable, when recovery cancels, and what the measures report. They do not check query shapes, internal step order or component markup.
- **The scheduled-delivery rule unit specs** (the only new seam), with an explicit `now`, cover the 60-minute lead at and just past a quarter-hour, the opening-exclusive and closing-inclusive edges, two periods with a break, a period past midnight, a Restaurant without hours, the last offered time of the day, a requested time that has gone stale, the Release time before and after acceptance, and the spring and autumn changes on 28 March 2027 and 25 October 2026. Prior art: the opening-hours schedule and delivery assignment-rules unit specs.
- **HTTP integration specs** at the existing routes, flag on and off. Store: the delivery-times route, placement with and without a requested time, refusal with `requested_delivery_time_unavailable` and nothing placed, the requested time on the Order read and progress. Partner: the requested time and sort order in the queue and details, acceptance and rejection unchanged. Delivery agent: a Delivery absent from the available list and refused for claiming before its Release time, present and claimable after. Admin: the requested time on the Order and the `scheduled_order` exclusion. Prior art: the restaurant basket, partner order placement, partner orders, delivery assignment and admin operations specs.
- **Recovery and attention workflow specs** run with an explicit `now`: no unassigned-timeout cancellation before the Release time plus the claim window, cancellation after it, attention due from the Release time, and the acceptance timeout unchanged. Prior art: the delivery unassigned-cancellation, order recovery and delivery attention specs.
- **By hand**, through the existing browser verification flow: the checkout choice, refusal recovery, confirmation and Order page in Danish and English on a phone and a wide screen; the partner queue and details; the agent's available list.

## Out of Scope

Ordering for later days; Restaurant-specific lead times, grids or release times; capacity limits per time or Restaurant; changing or removing the requested time after placement; Customer cancellation after acceptance; a reminder alert at Release time; computing or showing a "start preparing by" time; arrival estimates (Feature #56); a different price or commercial terms for Scheduled Orders; and seeded Scheduled Orders in the demo world.

## Further Notes

- The Feature grill added the glossary terms **Requested delivery time**, **Scheduled Order** and **Release time**, and the Order processing time exclusion, and recorded ADR-0024.
- This extends, and does not contradict, ADR-0009 (preparation and assignment proceed independently after acceptance), ADR-0011 (five-minute acceptance, unassigned timeout) and ADR-0015 (visible exclusions). For as soon as possible Orders the Release time equals acceptance, so every existing deadline keeps its meaning.
- Scheduled Orders depend on opening hours: with the `opening_hours` flag off, no Restaurant offers a time.
- Two choices were assumed during the grill and not discussed: the flag key `scheduled_delivery`, and operators seeing the requested time on the Order in Admin.
