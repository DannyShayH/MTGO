---
title: Restaurant opening hours specification
description: Specification for Feature 55, synthesized from the agreed discovery 271.
---

## Problem Statement

Restaurant staff open and close their Restaurant by hand every day. A Restaurant that always opens at 11:00 and closes at 22:00 depends on someone remembering to flip the Open/Closed switch at both times. When they forget, the Restaurant either misses Orders in the morning or keeps receiving them after the kitchen has gone home.

Customers see only "Open" or "Closed". A closed Restaurant gives no hint of when it opens again, and an open one gives no hint of when it closes, so a Customer cannot plan an Order for later in the day.

Customers can also fill a basket from a Restaurant that does not deliver to them. They may have browsed with a postcode the Restaurant does not serve, or not chosen a location at all. Nothing on the menu warns them, and the delivery area is first checked when they place the Order, after they have entered their address and reached payment. Only then is the Order refused.

## Solution

Restaurant staff set their Restaurant's weekly **Opening hours** on a new "Åbningstider" / "Opening hours" page in the partner app. Each weekday is either closed or has up to two periods, in 15-minute steps and Copenhagen time, and a period may run past midnight. An active Restaurant then opens and closes by itself within a minute of each time. The Open/Closed switch keeps working: a change by hand lasts until the next scheduled change. A Restaurant without opening hours works exactly as today. Overview shows the next change, History names "Opening hours" as the actor, and Customers see "Åbner kl. 11:00" / "Opens at 11:00" on a closed Restaurant's card and the opening hours on its menu. Operators see the hours read-only in Admin. Opening hours sit behind a default-off `opening-hours` flag.

Separately, and without a flag, Customers are told earlier when a Restaurant does not deliver to them. At checkout, saving a delivery address the Restaurant does not serve is refused on the address step, in the same request that saves the address, so checkout gets no slower.

## User Stories

### Restaurant staff: setting opening hours

1. As Restaurant staff, I want an "Åbningstider" / "Opening hours" page in the partner app's sidebar, so that I can find where my Restaurant's weekly hours are set.
2. As Restaurant staff, I want to see all seven weekdays with their periods, so that I can check the whole week at a glance.
3. As Restaurant staff, I want to mark a weekday as closed, so that my Restaurant never opens by itself on that day.
4. As Restaurant staff, I want up to two periods on one weekday, so that I can close between lunch and dinner.
5. As Restaurant staff, I want to choose times in 15-minute steps, so that I can set realistic hours without typing exact minutes.
6. As Restaurant staff, I want a period to end after midnight and still belong to the day it starts on, so that a Friday evening from 17:00 to 02:00 is written as Friday.
7. As Restaurant staff, I want saving refused with a reason on the field when periods overlap, an end equals its start, or a period past midnight overlaps the next day's first period, so that I never save hours that contradict themselves.
8. As Restaurant staff, I want a refused save to change nothing, so that my previous hours keep working.
9. As Restaurant staff, I want my save refused when a colleague saved different hours since I opened the page, so that I do not silently overwrite their change.
10. As Restaurant staff, I want to clear all opening hours, so that my Restaurant goes back to being opened and closed only by hand.
11. As Restaurant staff, I want the page in Danish and English, so that I can work in the language I chose.
12. As Restaurant staff, I want the page to work on a phone, so that I can change hours from the kitchen.

### Restaurant staff: automatic opening and closing

13. As Restaurant staff, I want my active Restaurant to open by itself at the start of each period, so that I do not have to remember the switch.
14. As Restaurant staff, I want my Restaurant to close by itself at the end of each period, so that no new Orders arrive after the kitchen has stopped.
15. As Restaurant staff, I want the closing time to also be the last time to order, so that there is one time per period to think about.
16. As Restaurant staff, I want Orders already placed to continue after a scheduled closing, so that Customers who ordered in time get their food.
17. As Restaurant staff, I want to close by hand during a period and stay closed until the next scheduled opening, so that a quiet or overloaded hour does not need a change to the hours.
18. As Restaurant staff, I want to open by hand outside the hours and stay open until the next scheduled closing, so that I can take Orders early on a busy day.
19. As Restaurant staff, I want a saved change to my hours to take effect immediately, so that shortening today's evening closes the Restaurant at once.
20. As Restaurant staff, I want Overview to show the next scheduled change, such as "Lukker kl. 22:00" / "Closes at 22:00", next to the Open/Closed switch, so that I know what will happen without opening the hours page.
21. As Restaurant staff, I want the next-change line to link to the hours page, so that I can adjust the hours from Overview.
22. As Restaurant staff, I want History to show "Åbningstider" / "Opening hours" as the actor of each scheduled change, so that I can tell an automatic change from a colleague's.
23. As Restaurant staff, I want my Restaurant to reach the state its hours say after the platform has been down, so that an outage does not leave it closed through a whole period.
24. As Restaurant staff, I want opening hours never to open my Restaurant while MTOGO has it inactive, so that participation stays MTOGO's decision.
25. As Restaurant staff, I want my Restaurant to stay Closed after MTOGO reactivates it until the next scheduled opening or until I open it, so that reactivation never surprises the kitchen with Orders.

### Customers

26. As a Customer, I want a closed Restaurant's card to say when it opens, such as "Åbner kl. 11:00" / "Opens at 11:00", or the weekday when it is not today, so that I know when I can order.
27. As a Customer, I want the menu page to show today's opening hours, so that I know how long I have to order.
28. As a Customer, I want to see the whole week's opening hours from the menu, so that I can plan an Order for another day.
29. As a Customer, I want a Restaurant without opening hours to look exactly as it does today, so that I am never shown hours that do not exist.
30. As a Customer, I want the existing "closed" refusal if I place an Order just after a scheduled closing, so that I am never charged for an Order the Restaurant will not cook.
31. _Dropped (discovery Q8):_ a menu warning for a browsed postcode the Restaurant does not serve. Browsing with a location already hides such Restaurants.
32. As a Customer, I want saving a delivery address the Restaurant does not serve to be refused on the address step with a message and a toast, such as "Restauranten leverer ikke til 2100" / "The Restaurant doesn't deliver to 2100", so that I find out before payment.
33. As a Customer, I want that check not to slow the address step, so that checkout stays as quick as it is now.
34. As a Customer, I want the warnings in Danish and English, so that I understand them in my language.

### Operators

35. As an MTOGO operator, I want the Admin Restaurant detail page to show the opening hours read-only next to Open/Closed, so that I understand why a Restaurant is open or closed.
36. As an MTOGO operator, I want History in Admin to show scheduled changes with the actor "Opening hours", so that I can tell them from staff changes.
37. As an MTOGO operator, I want the warning about revoking a Restaurant's last staff member to say that opening hours will still open it, so that I consider deactivating it instead.
38. As an MTOGO operator, I want the service fee's active days unaffected by opening changes, so that billing follows participation only.

### Access, release and evidence

39. As Restaurant staff, I want only my own Restaurant's opening hours to be readable and changeable by me, so that no other Restaurant's staff can change mine.
40. As a revoked staff member, Delivery agent, Customer or signed-out caller, I want every request to change opening hours refused, so that only authorized staff decide them.
41. As a team, we want opening hours behind a default-off `opening-hours` flag, so that we release them separately from deployment (ADR-0022).
42. As a team, we want hours neither shown nor applied while the flag is off, with each Restaurant keeping its current state, so that switching the flag off is safe.
43. As a team, we want the delivery warning released without a flag, so that Customers benefit as soon as it is deployed.
44. As a team, we want the demo seeds unchanged and Scarpetta without opening hours, so that seeded Orders and later seed reruns are unaffected.
45. As a team, we want every acceptance example on the discovery page traced to a test, so that the agreed rules stay true.

## Delivery of weekly hours (#273)

Restaurant staff can record a weekly schedule behind the default-off
`opening_hours` flag. Saving the schedule does not yet change the Restaurant's
Open/Closed state or add a History entry. Automatic opening, the next change,
Customer display and the Admin view are later slices of this Feature.

## Delivery of the Admin view (#276)

With the flag on, the Admin Restaurant detail shows the week read-only next to
Open/Closed. For the last authorized staff member of a Restaurant with opening
hours, the revoke warning is `opening_hours_will_open` instead of
`last_authorized_staff`: one message that says the hours will still open the
Restaurant with nobody to accept Orders, and suggests deactivation. Showing both
messages would first say that nobody can open the Restaurant, then that it
opens. Admin labels the `opening_hours` History actor "Opening hours". The enum
value and scheduled History entries come with automatic opening and closing
(#275), so no test of #276 checks that label yet; it stays open under #276. The
warning describes #275's behaviour, so the flag stays off until #275 is
delivered.

## Delivery of Customer hours (#274)

With the flag on, the store browse and menu reads return a Restaurant's
`opening_hours` and, while it is active and closed, `next_opening_at`. The
card's closed note becomes "Åbner kl. 11:00" / "Opens at 11:00" (with the
weekday when not today), the menu header shows today's periods, and a "Se
åbningstider" / "See opening hours" disclosure shows the week. The closed
banner on the menu adds the same opening line. The pure time rules (boundaries,
daylight saving, scheduled state, next opening and next change) are in
`src/workflows/opening-hours/schedule.ts`; the latest boundary and the apply
decision come with automatic opening (#275). The hours do not yet open or
close a Restaurant, so the flag stays off on staging until #275 is delivered.

Menu read time, measured on the development database with 40 interleaved
reads each of a Restaurant with two periods every day: flag off median
14.7 ms, p95 32.4 ms; flag on median 17.6 ms, p95 32.9 ms. The hours come in
the same Restaurant read, nothing per dish, and with the flag off the read is
unchanged.

## Delivery of automatic opening and closing (#275)

With the flag on, an active Restaurant with opening hours opens and closes by
itself: the `apply-opening-hours` job runs `applyOpeningHoursWorkflow` every
minute, and saving hours applies them at once under the same lock. Each change
is a History entry with the `opening_hours` actor, which Admin labels "Opening
hours". Overview shows the next change below the Open/Closed switch, linking
to the hours page. Staging passes `MTOGO_FF_OPENING_HOURS` to the backend, so
setting it to `true` in the Droplet `.env` and restarting turns the Feature on.

The History entry of a scheduled change carries `now` as its time, so a
second run at the same time finds it after the boundary and writes nothing.
Overview's next change follows the Restaurant's actual state rather than the
schedule alone: closed by hand during lunch, it shows the dinner opening, not
the lunch closing that would change nothing.

A save leaves a change by hand in force until the next boundary, as decision 3
says: when the save would apply a boundary it moved to between that change
and `now`, it records `opening_hours_settled_at` instead, and no run applies a
boundary at or before it. Without a change by hand in force, the save gives
the Restaurant the state the saved hours say at once, ignoring the changes the
old hours made after the latest boundary of the saved hours: hours that closed
it at 14:00 and are extended to 22:00 at 15:00 open it at once (#298). A
change by hand after that boundary, an activation or reactivation included,
still lasts until the next boundary, also when these are the Restaurant's
first hours: closed by hand at 11:30 while it had no hours, it stays Closed
when hours with an 11:00 opening are saved at 12:00 (story 25 for a
reactivation). Scheduled changes emit no event; nothing listens for openings
and closings yet.

## Implementation Decisions

### 1. Ownership and reuse

- Opening hours belong to the existing `restaurant` module, next to `is_open` and `RestaurantHistoryEntry`. No new module.
- The existing Open/Closed steps, the Restaurant lock they run under, the History entry and `evaluateNewOrderEligibility` are reused unchanged in meaning. Eligibility still reads only `is_active`, `is_open` and the delivery area; opening hours act only by changing `is_open`.
- The delivery warning reuses the delivery-area rule from `evaluateNewOrderEligibility` and the existing basket-refusal pattern. The check at placement in `completeCartWorkflow` stays as the final guard.

### 2. Data model

- A new `OpeningHoursPeriod` belongs to a Restaurant: an ISO weekday (1 Monday to 7 Sunday), `opens_at` and `closes_at` as minutes after local midnight in steps of 15 (0 to 1425). `closes_at` less than `opens_at` means the period ends the next day. A weekday with no periods is closed.
- `Restaurant` gains an `opening_hours_revision` counter, raised on each successful save, used to refuse stale saves.
- `Restaurant` gains a nullable `opening_hours_settled_at`, set when a save leaves a change by hand in force: boundaries at or before it do not apply (decision 3).
- `RestaurantHistoryEntry.actor_type` gains the value `opening_hours`. A scheduled entry stores the Restaurant's id as `actor_id` and "Opening hours" as `actor_name`; the apps show the localized label by `actor_type`. This needs a migration of the enum.

### 3. The opening-hours rule

One pure module holds every time rule, with `now` as an argument:

- **Validation:** at most two periods per weekday; steps of 15 minutes; an end equal to its start is refused; periods of one weekday must not overlap; a period past midnight must not overlap the next weekday's first period (Sunday wraps to Monday). Each refusal names the weekday and period.
- **Boundaries:** each period produces an opening and a closing instant in Europe/Copenhagen time, using the existing `copenhagen-time` helpers. A local time in the missing spring hour happens at 03:00; a local time in the repeated autumn hour uses the first occurrence.
- **Scheduled state:** open when `now` lies inside a period (opening inclusive, closing exclusive), otherwise closed.
- **Latest boundary and next change:** the most recent boundary at or before `now`, and the next boundary after `now` where the scheduled state changes.

The apply decision compares the latest boundary with the latest History entry of any kind (opened, closed, activated or deactivated):

```ts
// Decision shape for one Restaurant at `now`.
type ApplyDecision =
  | { change: "none" } // no hours, inactive and scheduled open, or the latest History entry is at or after the latest boundary
  | { change: "open" | "closed"; boundary_at: string }
```

For a run, this one comparison gives every agreed behaviour; a save uses its own rule (below). A change by hand, an activation or a reactivation after the latest boundary is left alone until the next boundary. A boundary missed during downtime is applied on the next run. A second run changes nothing, because the applied change is itself a History entry after the boundary. A scheduled opening never opens an inactive Restaurant; a scheduled closing of an already closed Restaurant writes nothing.

### 4. Applying the hours

- A new workflow applies the rule to every active Restaurant with opening hours, or to one Restaurant, at an optional `now`. For each Restaurant it takes the existing Restaurant lock, rereads its state, decides, and on a change sets `is_open` and appends the History entry with the `opening_hours` actor, in the same transaction the open and close steps use.
- A new scheduled job runs that workflow every minute, following the existing recovery jobs: no in-memory timer, the first tick after start is the catch-up, and each tick is bounded.
- Saving opening hours applies that Restaurant's hours immediately after the save, under the same lock, so an edit takes effect at once. With a change by hand in force it records `opening_hours_settled_at` instead; otherwise the Restaurant takes the state the saved hours say, unless a change by hand since their latest boundary holds it until the next one (#298).
- With the flag off, the job does nothing and saving is not reachable.

### 5. Partner API and pages

- `GET /partner/restaurants/:id/opening-hours` returns the week, the revision and the next change. `PUT` replaces the whole week atomically with the revision it read; a stale revision answers `409`, an invalid week answers `400` with each problem by weekday and period. Only authorized staff of that Restaurant may call them; others get `404`, as the other partner Restaurant routes do. With the flag off both answer `404`.
- The partner Restaurant read used by Overview adds the next scheduled change (kind and instant) when the Restaurant has opening hours.
- `/partner/me` `features` gains `opening_hours`, for the opening-hours Feature, so the sidebar entry and the Overview line appear only with the flag on.
- The "Åbningstider" / "Opening hours" page edits the seven weekdays with "closed" or up to two periods of 15-minute times, shows field-level refusals and keeps the previous hours on failure. Text comes from `packages/i18n`.

### 6. Store API and storefront

- With the flag on, the store browse and menu reads add each Restaurant's opening hours and, when it is active and closed, its next opening instant. With the flag off, or without hours, the fields are absent and the storefront shows today's Open/Closed.
- The card shows "Åbner kl. HH:MM" / "Opens at HH:MM" for an opening later today, and the weekday and time otherwise. The menu header shows today's periods, and "Se åbningstider" / "See opening hours" reveals the week, with past-midnight periods under the day they start.

### 7. Delivery warning

- There is no menu banner (dropped, discovery Q8): browsing with a location already hides Restaurants that serve none of its postcodes, and the menu read must not get slower. The menu read is unchanged.
- A validate hook on `updateCartWorkflow` checks a shipping postcode in the update against the delivery area of the basket's Restaurant. An empty basket is not checked. An unserved postcode is refused with a basket refusal code `basket_destination_not_served`, carrying the postcode and Restaurant, and the address is not saved. The hook reads only the Restaurant's delivery area, so the address step makes no extra round trip.
- The storefront address step maps that refusal to an inline message on the postcode and a toast, and stays on the address step. The check reads only the delivery area; a closed or inactive Restaurant is still refused at placement, as today.

### 8. Admin

- The Restaurant detail page shows the opening hours read-only next to Open/Closed, in English, when the flag is on. There are no controls to edit hours or to open or close.
- History shows the `opening_hours` actor as "Opening hours".
- The revoke-last-staff warning adds, when the Restaurant has opening hours, that they will still open it, and suggests deactivation.

### 9. Feature flag

- A new flag `opening_hours` with `MTOGO_FF_OPENING_HOURS`, default off, like the existing flags. Off: the partner hours routes answer `404`, the reads omit hours and next changes, the job does nothing, and each Restaurant keeps its current `is_open`. Stored hours stay and apply again when the flag is turned on: the latest boundary after the latest History entry is applied on the first run.
- The delivery warning and the `updateCartWorkflow` hook are not behind the flag.

### 10. Suggested order

Agreed in `/to-tickets`: the address-step refusal and staff setting opening hours can start at once; then Customers see opening hours; then automatic opening and closing with History; then read-only hours in Admin and the revoke warning. The address-step refusal is Should have; the opening-hours tickets stay Could have.

## Testing Decisions

- Good tests check external behaviour: which state a Restaurant is in at a given time, what History shows, what each actor can read and change, and what the Customer is told. They do not check query shapes, internal step order or component markup. Every acceptance example on the discovery page is traced to at least one test.
- **Opening-hours rule unit specs** (the main seam) with an explicit `now` cover validation refusals, two periods, a closed day, a period past midnight and its weekday, the opening-inclusive and closing-exclusive edges at the exact minute, changes by hand lasting until the next boundary, activation and reactivation during a period, inactive Restaurants, edits during a period, the next change, and the spring and autumn changes on 28 March 2027 and 25 October 2026. Prior art: the eligibility and participation unit specs and the delivery arrival-rules unit specs.
- **Apply workflow integration specs** run the workflow with an explicit `now`, as the delivery attention spec runs its recovery workflow. They cover a real opening and closing with the `opening_hours` History entry, a second run changing nothing, catch-up after a missed boundary, a staff change holding until the next boundary, an inactive Restaurant staying closed, the flag off changing nothing, existing Orders untouched by a closing, and the service fee's active days unchanged.
- **HTTP integration specs** use the existing endpoints and helpers. Partner: read and save, the immediate apply on save, `400` with field problems, `409` on a stale revision, `404` for other Restaurants' staff, refusal for revoked staff, agents, Customers and signed-out callers, and `404` with the flag off. Store: hours and next opening on browse and menu only with the flag on; an unserved shipping postcode refused with `basket_destination_not_served` and not saved; a served postcode saved; placement still refused for a closed Restaurant. Admin: hours on the Restaurant detail and the revoke warning. Prior art: the restaurant opening, partner restaurants, restaurant browsing, restaurant basket and restaurants HTTP specs.
- **By hand**, through the existing browser verification flow and without Playwright specs: the partner hours page and Overview line in Danish and English on a phone and wide screen, keyboard focus and field errors; the card, menu header and week view; the address-step message and toast; and the Admin detail. Compare the address step's response time with the #253 measurement and record it.

## Out of Scope

Holidays and exceptional closures, and extra opening dates (later, Could have); a separate last-order time; more than two periods per day or times off the 15-minute steps; operators editing opening hours or opening and closing Restaurants; opening hours affecting dish availability, preparation capacity or delivery times (#56); checking at the address step whether the Restaurant is closed or inactive, which placement still refuses; and seeded opening hours in the demo world.

## Further Notes

- Decisions and acceptance examples come from [discovery #271](/MTGO/product/restaurant-opening-hours/). This does not conflict with [ADR-0008](/MTGO/architecture/decisions/0008-role-boundaries-and-restaurant-activation/), which keeps manual opening as the baseline and places automatic opening outside the initial journey; opening hours act only through `is_open`, and the activation rules are unchanged.
- The demo seeds open Restaurants before placing Orders, and the order-progress seed skips closed Restaurants. Seeded data is unaffected, but setting opening hours on Scarpetta with the flag on would make a later rerun skip it. Demonstrate opening hours live on a secondary Restaurant.
- The `opening_hours` History actor is a new value that later readers of History, such as Feature #54's measures, must accept without counting it as a person.
- The address-step check depends on the basket's Restaurant being known before the address is saved, which the checkout order guarantees today.
