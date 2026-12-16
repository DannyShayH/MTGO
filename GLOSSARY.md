# MTOGO

MTOGO is the team's food-ordering platform. This glossary holds the language of the product and of the way the team works.

## Product

**Customer**:
A person with a personal MTOGO account who orders food.
_Avoid_: Buyer, client, user (when the customer role matters)

**Saved delivery address**:
A delivery location a Customer keeps in their personal account for reuse when ordering.
_Avoid_: Order destination (when referring to the reusable saved details)

**Order language**:
The Danish or English language confirmed for an Order's status communications, preserved when the Customer later changes their language preference.
_Avoid_: Current language preference (when referring to an existing Order)

**Order contact details**:
The Customer name and phone confirmed for an Order's delivery contact and status communications, preserved when personal account details later change.
_Avoid_: Current profile (when referring to an existing Order's contact details)

**Restaurant**:
One food preparation and pickup location supplying its own menu through MTOGO, including a catering business operating that way. Separate branches are separate Restaurants.
_Avoid_: Chain, supplier account (when referring to one location)

**Cuisine**:
A kind of food a Restaurant serves, chosen by its Restaurant staff from MTOGO's fixed bilingual list (for example Pizza or Mellemøstligt). A Restaurant may have several or none; Customers filter the homepage by it.
_Avoid_: Category (that is a menu section), tag, food type

**Restaurant staff**:
People authorized to operate a Restaurant on MTOGO.
_Avoid_: Restaurant admin, platform admin

**Active Restaurant**:
A Restaurant explicitly approved by MTOGO to participate in the platform. It can temporarily be closed for new Orders while remaining active.
_Avoid_: Open Restaurant (when referring to platform participation)

**Open Restaurant**:
An active Restaurant currently accepting new Orders within its delivery area.
_Avoid_: Active Restaurant (when referring to current ordering availability)

**Opening hours**:
The weekly periods, in Copenhagen time, during which an active Restaurant opens for new Orders by itself. A period belongs to the weekday it starts on, even when it ends after midnight.
_Avoid_: Schedule, business hours, availability (when referring to the weekly pattern)

**Delivery area**:
The set of Danish postal codes a Restaurant delivers to. A destination is served when its postal code is in the set.
_Avoid_: Operating area (that is the Delivery agent's), radius, zone

**Activation requirements**:
The six things an active Restaurant must have at activation: a pickup address, contact details, authorized Restaurant staff, agreed common commercial terms, a published menu and a delivery area.
_Avoid_: Onboarding checklist, approval criteria

**Published menu**:
A Restaurant menu with at least one published dish named in Danish and English, sold out or not.
_Avoid_: Approved menu, draft menu

**Menu category**:
A Restaurant's own grouping of dishes, such as Pizza or Drinks. Each dish belongs to exactly one category; categories are neither nested nor shared between Restaurants.
_Avoid_: Shared category, subcategory

**Sold-out dish**:
A published dish that stays visible on the menu but cannot be ordered until Restaurant staff mark it available again.
_Avoid_: Removed dish, unpublished dish

**Allergen catalogue**:
The shared list of 14 EU allergen groups, identified by their stable Annex II numbers and named in Danish and English. Halal, chili and garlic are additional food labels, not EU allergen groups.
_Avoid_: Restaurant-defined allergens, EU allergens 15–17

**Common commercial terms**:
The one named version of the commission tiers and service fee that every Restaurant agrees to in the MVP, such as "Common MVP terms v1".
_Avoid_: Contract, price list, individual terms

**Staff invitation**:
An operator's offer of Restaurant staff access to one named person. The person becomes authorized Restaurant staff only when they accept it.
_Avoid_: Signup, registration

**Delivery agent**:
An MTOGO employee responsible for collecting food from a Restaurant and delivering it to a Customer.
_Avoid_: Driver, courier partner, contractor

**MTOGO operator**:
An internal employee responsible for operating the MTOGO platform.
_Avoid_: Admin, user (when the operator role matters)

**Order**:
A Customer's paid purchase of food from exactly one Restaurant for one delivery destination and one intended delivery. It awaits Restaurant acceptance when first placed.
_Avoid_: Basket, payment, delivery (when referring to the purchase)

**Requested delivery time**:
The Copenhagen time later the same day, on a quarter-hour, at which a Customer asks for an Order to be delivered. It is fixed when the Order is placed. It is the Customer's request, not a promise or an arrival estimate: the Order timeline's recorded milestones stay authoritative.
_Avoid_: Delivery time, ETA, arrival estimate, slot

**Scheduled Order**:
An Order placed with a Requested delivery time. Every other Order is for delivery as soon as possible, which stays the default. A Scheduled Order costs the same and follows the same commercial terms.
_Avoid_: Pre-order, future order, delayed order

**Release time**:
The moment an Order's Delivery becomes claimable by Delivery agents, from which the claim deadline runs. For a Scheduled Order it is 45 minutes before the Requested delivery time, or acceptance if that is later; for any other Order it is acceptance.
_Avoid_: Dispatch time, pickup time

**Arrival estimate**:
The window, such as 18:35–18:50 on the Copenhagen clock, in which a Customer's accepted as soon as possible Order is expected to arrive. It is calculated when the Customer reads the Order's progress, from the latest recorded milestone, the remaining phase times and the trip's route duration, and moves only when a milestone is recorded. It is shown beside the timeline, never as a step of it, and is never stored, notified, measured or promised. A Scheduled Order has none.
_Avoid_: ETA, delivery time, promised time, Requested delivery time

**Payment attempt**:
A submitted request to pay for one reviewed purchase. It can be declined, uncertain or successful; only successful payment places an Order. A retry after a definite decline is a new attempt for the same intended purchase.
_Avoid_: Order, charge (when the outcome is still uncertain)

**Delivery**:
The collection and transport of an Order's food from its Restaurant to its Customer's destination.
_Avoid_: Order, payment

**Feedback**:
The ordering Customer's voluntary assessment of a delivered Order, with separate ratings for food, overall experience and the individual Delivery agent.
_Avoid_: Complaint, agent rating (when referring to the whole assessment)

**Full refund**:
The return of everything a Customer paid for a cancelled Order. It stays unresolved until the payment provider confirms success, however many attempts that takes.
_Avoid_: goodwill payment, chargeback

**Operator cancellation**:
An MTOGO operator's cancellation of an accepted, unfinished Order, with a Full refund or a Partial refund and a recorded reason.
_Avoid_: Customer cancellation, rejection, release (of a Delivery)

**Partial refund**:
The return of 25, 50 or 75% of what is still refundable of a Customer's payment when an operator cancels an Order the Customer is partly responsible for after its food was prepared; MTOGO retains the rest. Like a Full refund, it stays unresolved until the payment provider confirms success.
_Avoid_: goodwill payment, discount, compensation

**Problem report**:
A Delivery agent's notice to MTOGO operators that their active Delivery has a problem, with a category and an optional note. It asks for operator attention and changes nothing about the Delivery.
_Avoid_: Complaint, Feedback, escalation (when the Customer is unreachable)

**Order timeline**:
The Customer's website view of the recorded business progress of one Order. Location on a delivery map is separate from confirmed pickup and handover milestones.
_Avoid_: SMS delivery history, live location tracking

**Delivery map**:
The ordering Customer's view of the Delivery agent's latest shared position during an active Delivery, with its age and accuracy. It does not establish pickup, arrival or handover.
_Avoid_: Route plan, arrival estimate, proof of delivery

**Commission**:
The variable fee a Restaurant owes MTOGO on a successfully delivered Order's value excluding VAT.
_Avoid_: Service fee, delivery charge

**Food credit**:
The food value owed to a Restaurant for an Order, excluding VAT, determined by its outcome and who bears any failure loss.
_Avoid_: Commission, Customer refund, bank payout

**Restaurant statement**:
A Copenhagen calendar month's commercial account of a Restaurant's food credits, commission, service fees, adjustments and resulting balance, excluding VAT. The current month is provisional; a closed month stays fixed and later adjustments appear in the month they are recorded.
_Avoid_: Tax invoice, completed bank payout, settlement (when referring to an actual transfer)

**Adjusted later**:
A delivered handover, prepared-food credit or cancellation without prepared food that a closed Restaurant statement was still waiting for at its month's end, which finance has accounted for since. Any amount is counted once, as an adjustment in the month it was recorded. The closed month no longer withholds its own fixed amounts for it, but notes it with a link to that month (ADR-0026).
_Avoid_: recovered, resolved (for a closed month)

**Monthly statement balance**:
A Restaurant statement's food credits minus commission and service fee, plus signed adjustments, excluding VAT. It represents that month's activity without carrying earlier monthly balances forward.
_Avoid_: Bank balance, outstanding payout, cumulative amount owed

**Service fee**:
A fixed monthly fee per active Restaurant, separate from Commission.
_Avoid_: Commission, per-order fee, customer delivery charge

**Bonus pool**:
The monthly budget available for Delivery agent bonuses, capped by positive commission remaining after refunds, reversals, MTOGO-funded food compensation and carried losses. A refund reduces it only through the commission it reverses, never by the refunded amount itself.
_Avoid_: Payroll, salary, total revenue

**Carried loss**:
A negative Bonus pool funding balance moved into the next month's funding, so that month must earn it back before any Bonus pool exists. It never reduces an award already finalized or an agent's wages.
_Avoid_: Wage deduction, clawback, debt

**Bonus points**:
A Delivery agent's weighted share of the food value excluding VAT of the Orders they delivered in a Copenhagen calendar month, reflecting pickup hours and agent ratings when calculating a share of the Bonus pool.
_Avoid_: Feedback points, salary, money

**Bonus award**:
A finalized monetary bonus for a Delivery agent for a calendar month, on top of the agent's salary and never a replacement for it.
_Avoid_: Bonus points, salary, pay per delivery

**Open Order**:
A paid Order that has not been delivered, cancelled or marked failed.
_Avoid_: Pending payment, unresolved refund

**Order processing time**:
The elapsed time from placing a paid Order to confirmed handover of its food. Scheduled Orders are excluded and counted as an exclusion.
_Avoid_: Work item cycle time, Feature lead time

**Delivery transit time**:
The elapsed time from a Delivery agent's confirmed pickup of an Order's food to its confirmed handover.
_Avoid_: Delivery time, arrival time, Order processing time

**Unfulfilled Order**:
An Order that ended without its food being handed over to the Customer, whether it was cancelled or its Delivery failed.
_Avoid_: Failed Order, lost Order

## Way of working

**Feature**:
A demonstrable business capability represented by a parent issue whose eventual sub-issues are the work items. It remains a Feature while it has no sub-issues and is complete when its agreed business outcome is accepted and all required work items are delivered.
_Avoid_: Work item, task (when referring to the capability)

**Feature flag**:
A switch that releases or withholds a Feature's behaviour independently of deployment. It never changes recorded business facts, and it is removed once the Feature is accepted.
_Avoid_: Toggle, kill switch

**Feature lead time**:
The Copenhagen calendar days from the earliest Start date of a Feature's sub-issues, including discovery work items and former sub-issues that were moved or unlinked after they started, to completion of its last required work item. Discussion only on the parent does not supply a start.
_Avoid_: Work item cycle time, time since the parent was created

**Feature age**:
The Copenhagen calendar days since an unfinished Feature's earliest work item Start date. It measures ongoing time, not completed delivery.
_Avoid_: Feature lead time (before completion), work item age

**Work item**:
An issue on the project board that has no sub-issues and is not a Feature. Parent issues and Features awaiting sub-issues are excluded; their work items are counted instead.
_Avoid_: Task, card, ticket (when counting flow)

**WIP**:
The work items with status `In Progress` or `Delivery Initiated` at a given moment. Work items in `Ready` are the ready queue, not WIP.
_Avoid_: Active work, ongoing issues

**Ready queue**:
The work items with status `Ready`, waiting to be pulled.

**Cycle time**:
The number of Copenhagen calendar days from a work item's Start date to its latest closing date; same-day work counts as zero and displays as “< 1 day”.
_Avoid_: Lead time, duration

**Elapsed time**:
The wall-clock time from the first move to `In Progress` on the Start date to the latest close, rounded to the nearest minute. It includes waiting time and is shown beside cycle time. When the start moment is missing or invalid it is "Not available" and listed as a data problem.
_Avoid_: Cycle time (that counts calendar days)

**Throughput**:
The number of work items closed as completed in one ISO week.
_Avoid_: Velocity

**Work item age**:
The number of calendar days from a work item's start date to today, for a work item that is not closed. It is counted the same way as cycle time.
_Avoid_: Age, staleness

**Old work item**:
An active work item whose work item age is above the current aging limit. The limit is a fixed number of days until there is enough history, then a percentile of past cycle times.
_Avoid_: Stale issue

**Blocked**:
A work item that is not closed and has the `blocked` label. A blocked work item in WIP is blocked WIP.

**Closed without delivery**:
A work item closed as "not planned". It counts in neither throughput nor cycle time.
_Avoid_: Cancelled, dropped

**Data problem**:
A fact about a work item or Feature that prevents a metric from being calculated honestly, such as a missing or invalid required date, missing start moment for elapsed time, missing close reason or status, or a Feature marked complete while required work remains undelivered. A data problem is shown, never filled in with an invented value.
_Avoid_: Bad data, error

**Flow review**:
The weekly page that sums up a week's flow metrics, the work items that were old or blocked, and the issues that changed how the team worked. The decisions themselves were made at the daily meeting and recorded as issues.
_Avoid_: Retro, status meeting

**Improvement experiment**:
One concrete change to the way of working, with an expected effect and a way to check it, tried for one week and followed up at the next flow review.
_Avoid_: Action point, improvement
