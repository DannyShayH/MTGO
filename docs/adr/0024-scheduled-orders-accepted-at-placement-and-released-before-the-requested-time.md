# Scheduled Orders are accepted at placement and released 45 minutes before the requested time

Agreed on 2 December 2026 in the Feature grill for Feature #189. Customers may give an Order a Requested delivery time later the same Copenhagen day. Every existing clock runs from placement or acceptance: five minutes to accept, then 30 minutes for a Delivery agent to claim, with no gate on preparation. Without a change, a dinner Order accepted at 15:00 would tie up an agent for hours or be cancelled as unassigned at 15:30. We keep the acceptance clock and move the claiming clock:

- **Acceptance stays at placement.** The five-minute acceptance deadline, the acceptance-timeout recovery and Customer cancellation before acceptance are unchanged. Accepting commits the Restaurant to preparing for the requested time. So the Restaurant must be receiving new Orders when the Order is placed, and the requested time must fall inside one of its opening-hours periods later that day. A Restaurant without opening hours offers only as soon as possible.
- **Same day, quarter-hour grid, 60-minute minimum lead.** These are fixed platform-wide values, not per Restaurant. Only Copenhagen times that occur exactly once that day are offered, so the repeated autumn hour is skipped. Placement checks the requested time again and refuses it if it no longer qualifies.
- **Release time decides claiming.** A Scheduled Order's Delivery becomes claimable at its Release time: 45 minutes before the requested time, or acceptance if that is later. The 30-minute claim window and the unassigned-timeout cancellation run from the Release time. For as soon as possible Orders the Release time is acceptance, so nothing changes for them.
- **Preparation stays with Restaurant staff.** The system shows the requested time and orders the queue by it, but does not gate or schedule preparation.
- **Measures stay honest.** Scheduled Orders are excluded from Order processing time and counted as an exclusion (ADR-0015). Attention thresholds that ran from acceptance run from the Release time instead.
- **The `scheduled_delivery` flag gates only the choice at checkout** (ADR-0022). Scheduled Orders already placed keep their requested time and Release time.

## Considered options

- **Claimable at acceptance, as today**: an agent claiming at 15:00 for 18:30 is blocked from other work (one active Delivery at a time), and the claim deadline would cancel the Order long before it is needed.
- **Acceptance close to the requested time**: the Customer pays hours ahead and can be rejected minutes before dinner, and the five-minute acceptance rule from placement no longer holds.
- **Measuring Scheduled Orders from the Release time**: this would quietly change what Order processing time means instead of showing that Scheduled Orders are left out.
