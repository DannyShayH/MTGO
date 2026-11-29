---
title: Restaurant opening hours
description: Decisions from Feature 55 discovery 271.
---

Discovery [#271](https://github.com/DannyShayH/MTGO/issues/271) refines [Feature #55](https://github.com/DannyShayH/MTGO/issues/55). This page records discovery in progress rather than a specification or implemented capability. The team invokes `/to-spec` and `/to-tickets` separately; the resulting [specification](/MTGO/product/restaurant-opening-hours-spec/) is synthesized from these decisions.

Earlier decisions stand. [ADR-0008](/MTGO/architecture/decisions/0008-role-boundaries-and-restaurant-activation/) keeps manual opening as the baseline and leaves automatic opening outside the initial journey; this discovery adds **Opening hours** on top of it without changing activation, delivery areas or dish availability. The discovery also takes in an earlier delivery-area warning for Customers, agreed as its own slice of #55.

## Refined user stories

- As Restaurant staff, I want to set my Restaurant's weekly opening hours, so it opens and closes for new Orders by itself.
- As Restaurant staff, I want to close or open by hand at any time, so a quiet afternoon or a busy evening does not need a change to the hours.
- As a Customer, I want to see a Restaurant's opening hours and when a closed Restaurant opens, so I know when I can order.
- As a Customer, I want to be told on the address step, before payment, that a Restaurant does not deliver to my postcode, so I do not reach payment for nothing.
- As an MTOGO operator, I want to see a Restaurant's opening hours in Admin, so I understand why it is open or closed.

## Facts found in the code

- `Restaurant` has separate `is_active` and `is_open` flags. Staff open and close with the Open/Closed switch on the partner app's Overview page (`changeRestaurantOpeningStep`, #79). Operators cannot open or close; deactivation also closes, and reactivation leaves the Restaurant Closed.
- Every activation, deactivation, opening and closing is an append-only `RestaurantHistoryEntry` with time and actor. `actor_type` is `user` or `restaurant_staff`. The service fee counts active days from activation and deactivation only (ADR-0006).
- New Order eligibility (`evaluateNewOrderEligibility`) requires active, open and a delivery area containing the destination. Adding to the basket checks only the one-Restaurant rule. The delivery area is first checked when the Customer places the Order (`completeCartWorkflow` validate hook), and the storefront then explains the refusal (`explainBasketReview`).
- The browsing location (one postcode or one town) is a URL filter only. It travels to the menu page, but the menu does not compare it with the delivery area.
- The partner app has a sidebar (Overview, Menu, Categories, Allergens, Orders, Operations, Ratings, Statements). The storefront Restaurant card shows Open or Closed with a short note; no opening hours are recorded or shown anywhere.
- The demo seeds open each Restaurant before placing Orders, and `seed-demo-order-progress.ts` skips a Restaurant that is closed.

## Agreed decisions

### Scope

| Question                   | Decision                                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1: Holidays and closures  | Exceptional closures and extra opening dates are **later (Could have)** and not part of the first slices. Staff close by hand on a holiday.                                                                                          |
| Q2: What opening hours do  | Opening hours open and close an active Restaurant **automatically**. They are not information only, so a Customer never sees "open until 22:00" on a Restaurant that is closed for another reason than a change by hand.             |
| Q7: Delivery warning       | The earlier delivery-area warning is **its own slice of #55**, independent of opening hours, so it can ship first. The rule itself belongs to #46 and is unchanged; only where the Customer learns about it moves earlier.           |
| Q20: Suggested slice order | A suggestion for `/to-tickets`, not the ticket design: (1) delivery warning; (2) staff set opening hours and Customers see them, without automatic changes; (3) automatic opening and closing; (4) read-only opening hours in Admin. |

### Opening hours

| Question                      | Decision                                                                                                                                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q3: Shape of a week           | Per weekday, either closed or up to **two periods** (for example 11:00–14:00 and 17:00–22:00), in **15-minute steps**, in Copenhagen time.                                                                                                                           |
| Q4: Past midnight             | A period may end after midnight, such as 17:00–02:00. It belongs to the weekday it starts on: Friday 17:00 to Saturday 02:00 is Friday.                                                                                                                              |
| Q10: Changes by hand          | The Open/Closed switch works as today. A change by hand lasts **until the next scheduled change**: closing at 12:00 during 11:00–14:00 stays closed until 17:00 unless staff reopen; opening at 15:00 outside the hours stays open until the next scheduled closing. |
| Q11: No opening hours         | A Restaurant without opening hours behaves exactly as today, opened and closed only by hand. Clearing all hours returns to that.                                                                                                                                     |
| Q12: Activation               | Opening hours never open an inactive Restaurant. Activation or reactivation during a period leaves the Restaurant Closed until the next scheduled opening, unless staff open it by hand, as agreed in #43.                                                           |
| Q13: History and billing      | A scheduled opening or closing appears in History with the actor **"Åbningstider" / "Opening hours"**, never a person. The service fee still counts active days only, so opening changes do not affect it.                                                           |
| Q15: Punctuality and recovery | A scheduled change takes effect **within one minute** of its time. After a restart, a Restaurant is put straight into the state its hours say. A Customer may meet the existing `restaurant_closed` refusal up to a minute either side.                              |
| Q16: Editing during a period  | A saved edit counts as a scheduled change: the Restaurant immediately takes the state the new hours say. Changing today's closing from 22:00 to 20:00 at 21:00 closes it at once.                                                                                    |
| Q17: Last orders              | The closing time is also the last time to order. There is no separate last-order setting; staff who want a buffer set an earlier closing. Existing Orders continue after closing, as with a closing by hand.                                                         |
| Q21: Last staff member        | Opening hours keep opening a Restaurant whose last staff member is revoked. The existing Admin warning about revoking the last staff member also says that opening hours will still open it and suggests deactivation. No new rule.                                  |
| Q22: Invalid hours            | Saving is refused with a reason on the field, and nothing is saved, when a day's periods overlap, an end equals its start, or a period past midnight overlaps the next day's first period.                                                                           |
| Q23: Daylight saving          | On the spring change, a time inside the missing 02:00–03:00 hour happens at 03:00. On the autumn change, a time inside the repeated hour uses its first occurrence.                                                                                                  |

Because each scheduled change is recorded in History (Q13), the opening state is written when a change is due rather than worked out on each read. A Medusa scheduled job in `src/jobs` running every minute is the expected mechanism; the specification confirms it and its locking with the existing opening and deactivation steps.

### Where it is shown

| Question             | Decision                                                                                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q5: Restaurant staff | A new partner-app sidebar page, **"Åbningstider" / "Opening hours"**. Overview keeps the Open/Closed switch and adds the next change, such as "Lukker kl. 22:00" / "Closes at 22:00", linking to the page.                                                    |
| Q6: Customers        | A closed Restaurant's card says "Åbner kl. 11:00" / "Opens at 11:00" in place of the plain closed note. The menu page shows today's hours in the header and the whole week behind "Se åbningstider" / "See opening hours". Without hours, both look as today. |
| Q19: Operators       | The Admin Restaurant detail page shows the opening hours read-only, in English, next to Open/Closed. Operators still cannot open, close or edit hours.                                                                                                        |
| Q18: Feature flag    | Opening hours sit behind a new default-off flag, `opening-hours` (ADR-0022). With the flag off, hours are neither shown nor applied and each Restaurant keeps its current state.                                                                              |

### Delivery warning

| Question             | Decision                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q8: On the menu      | **Dropped** during `/to-tickets` (29 November 2026). Browsing with a location already hides Restaurants that serve none of its postcodes, so a menu banner would only reach a Customer arriving by a direct link, and the menu read is already slow; any extra lookup is not worth it. The address-step check (Q9, Q14) covers the reported problem.                                                                             |
| Q9, Q14: At checkout | The delivery area is checked when the delivery address is saved, inside the same backend request, so the address step gets no extra round trip. An unserved postcode is refused on the address step with an inline message and a toast, such as "Restauranten leverer ikke til 2100" / "The Restaurant doesn't deliver to 2100", and the address is not saved. The address-step response time improved in #253 is the benchmark. |
| Q18: Flag            | The delivery warning ships without a flag: it changes no rule, only when an existing refusal is shown. The check at placement stays as the final guard.                                                                                                                                                                                                                                                                          |

### Demo data

| Question        | Decision                                                                                                                                                                                                                                                                                                                                                       |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q24: Demo seeds | The demo seeds stay unchanged and record no opening hours. Seeded Orders, statements and measures are unaffected, because opening hours only decide new Orders. The feature is shown live by setting hours in the partner app, never on Scarpetta: with the flag on, an automatic closing would make a later seed rerun or `seed-demo-order-progress` skip it. |

## Acceptance examples

Times are Copenhagen time. "Hours" means the Restaurant's opening hours and the `opening-hours` flag is on, unless stated.

| Topic                | Example                                                                                             | Expected                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Two periods          | Tuesday hours 11:00–14:00 and 17:00–22:00; it is Tuesday 10:59, 11:00, 14:00 and 22:00.             | Closed at 10:59, open from 11:00, closed from 14:00, open from 17:00, closed from 22:00. Each change is in History.            |
| Closed day           | Monday is closed all day.                                                                           | The Restaurant stays closed on Monday; the card says when it opens on Tuesday.                                                 |
| Past midnight        | Friday 17:00–02:00; Saturday 12:00–22:00.                                                           | Open Friday 17:00 to Saturday 02:00, then closed until Saturday 12:00. The week view shows 17:00–02:00 under Friday.           |
| Closed by hand       | Hours 11:00–14:00 and 17:00–22:00; staff close at 12:00.                                            | Closed until 17:00, then open by itself.                                                                                       |
| Opened by hand       | Hours 11:00–14:00 and 17:00–22:00; staff open at 15:00.                                             | Open from 15:00 and through the evening period, closed at 22:00.                                                               |
| No hours             | The Restaurant has no opening hours.                                                                | Opened and closed only by hand; the card and menu look as today.                                                               |
| Inactive             | An inactive Restaurant has hours 11:00–22:00; it is 12:00.                                          | It stays Closed. Opening hours never open an inactive Restaurant.                                                              |
| Reactivation         | MTOGO reactivates the Restaurant at 12:00 during 11:00–14:00.                                       | Closed until 17:00 unless staff open it by hand.                                                                               |
| Edit during a period | At 21:00 staff change today's closing from 22:00 to 20:00.                                          | The Restaurant closes at once; History shows the closing with the actor "Opening hours".                                       |
| Invalid hours        | Staff save 11:00–15:00 and 14:00–22:00 for one day.                                                 | Refused: the periods overlap. Nothing is saved.                                                                                |
| Invalid overnight    | Friday 18:00–03:00 and Saturday 02:00–14:00.                                                        | Refused: Friday's period overlaps Saturday's first period.                                                                     |
| Daylight saving      | Saturday 27 March 2027 hours 20:00–02:30; the clocks go forward at 02:00 on Sunday.                 | The closing happens at 03:00.                                                                                                  |
| Existing Orders      | An accepted Order is being prepared at the scheduled 22:00 closing.                                 | It continues as normal; only new Orders stop.                                                                                  |
| Payment at closing   | A Customer places the Order at 22:00:30, after the scheduled closing has taken effect.              | The existing `restaurant_closed` refusal; no Order and no charge.                                                              |
| Restart              | The backend is down from 10:55 to 11:10 with an 11:00 opening.                                      | Open as soon as it is back, with the opening in History.                                                                       |
| History and billing  | A month of scheduled openings and closings for an active Restaurant.                                | History lists each with "Opening hours" as actor; the service fee's active days are unchanged.                                 |
| Flag off             | Hours are saved and the flag is turned off at 15:00 while the Restaurant is closed between periods. | It stays closed until staff open it; hours are no longer shown or applied.                                                     |
| Operators            | An operator opens the Restaurant in Admin.                                                          | The hours are shown read-only; there is no control to edit them or to open or close.                                           |
| Address step         | At checkout the Customer saves a delivery address in 2100, which the Restaurant does not serve.     | The address step shows "The Restaurant doesn't deliver to 2100" and a toast; the address is not saved; payment is not reached. |
| Address step speed   | A Customer saves a served address.                                                                  | No extra round trip; the step responds as fast as after #253.                                                                  |

## Medusa and recipe comparison

- The Restaurant-Delivery Marketplace recipe and Medusa Eats keep only an open flag and have no opening hours; MTOGO already extended that with participation and history (#43).
- Medusa scheduled jobs (`src/jobs`, a cron schedule in the job's `config`) can run every minute, which meets Q15. The existing recovery jobs follow this pattern.
- The address step saves through `updateCartWorkflow`; its validate hook can check the shipping postcode in the same request, as the basket checks already do in `addToCartWorkflow` and `completeCartWorkflow`.
- The partner app's sidebar and the Medusa Admin Restaurant detail page are MTOGO code and need no new extension point.

## Boundaries

- **#43 onboarding and opening:** owns activation, deactivation, the Open/Closed switch and History. #55 adds a scheduled actor and never changes the activation rule.
- **#44 menus:** owns dish availability; opening hours do not make dishes sold out.
- **#46 paid ordering:** owns the delivery-area rule and the check at placement. #55 shows the same refusal earlier and changes no rule.
- **#52 statements:** the service fee counts active days only; opening hours do not affect it.
- **#54 operations monitoring:** a scheduled closing is not an Unfulfilled Order; Orders already placed continue.
- **#56 estimated arrival times:** opening hours promise no delivery time.

## Out of scope

Holidays and exceptional closures (later, Could have); a separate last-order time; operators editing hours or opening and closing; opening hours for preparation capacity or delivery time; seeded opening hours in the demo world.
