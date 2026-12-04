# Operator cancellation with a Partial refund when the Customer shares a prepared-food loss

Agreed on 3 December 2026 in the grill for issue #293. Until now an Operator cancellation always returned everything the Customer paid (ADR-0011), and ADR-0006 kept partial refunds outside the MVP. When the Customer is partly to blame for a failed Order after the food was prepared, for example a wrong address or not answering at handover, MTOGO had to refund everything and carry the whole prepared-food loss. We add one narrow exception:

- **Cancel with partial refund** is a separate operator action, on the Admin Operations page only. Cancel with full refund and its places stay as they are.
- **Only for prepared food.** It is refused with `preparation_not_started` until the Restaurant has started preparing. Before that there is no prepared-food loss for the Customer to share.
- **Fixed shares: 25, 50 or 75%** of everything still refundable, VAT included, rounded once to two decimals with halves away from zero. The rest is retained. 100% is the Full refund; cancelling without any refund stays refused, so a Partial refund with nothing captured left to refund is refused with `nothing_to_refund`.
- **Otherwise the same Operator cancellation.** Same stages, guard, refusals, required reason and repeat handling, and the same `operator_cancelled` category. The refund obligation records `refund_percentage` and `retained_amount`, and since #312 also `paid_amount`, what the Customer paid; all are empty for a Full refund. A retry reuses the stored amount and idempotency key.
- **The Restaurant is unaffected.** It gets the full food value excluding VAT as its prepared-food credit, with no commission, booked as MTOGO-funded as before. Its statement does not change.
- **Finance is unchanged for now.** The retained money reduces MTOGO's real loss, but the credit is still booked as MTOGO-funded, so the Bonus pool (#53) counts MTOGO's cost slightly high. That is a conservative error. Splitting the funding is left to a later decision.
- **Who sees what.** The Customer sees what was refunded of what they paid, never the operator's reason. Restaurant staff and the Delivery agent see what they see for any Operator cancellation. The Unfulfilled Order rate keeps counting it under MTOGO.

This supersedes the "full refund only" parts of ADR-0006 ("Customer refunds return the full amount actually paid"; partial refunds outside the MVP) and ADR-0011 (Operator cancellation always with a Full refund). Their other decisions stand. Goodwill refunds, free amounts, line-item refunds and refunds after delivery stay out of scope.

## Considered options

- **A free amount or a picked set of Order lines**: more flexible, but harder to explain to the Customer and on statements, and harder to test. Fixed shares were preferred.
- **Allowing it before preparation**: MTOGO would keep Customer money with no prepared-food loss behind it.
- **Booking the credit as part Customer-funded and part MTOGO-funded**: exact for the Bonus pool, but it changes the finance journal, statements and #53, and gives the Restaurant two lines for one Order. Deferred.
- **A new cancellation category**: would split "who cancelled" from existing readers such as statements and the Unfulfilled Order rate for no gain. The refund obligation records how much was refunded instead.
