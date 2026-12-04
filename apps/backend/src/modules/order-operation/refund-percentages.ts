/**
 * The shares of the refundable amount an operator may refund when cancelling
 * with a partial refund (#293; ADR-0025). 100% is Cancel with full refund;
 * cancelling without any refund stays refused. Free of server imports, so
 * the Admin confirmation offers the same choices.
 */
export const REFUND_PERCENTAGES = [25, 50, 75] as const
export type RefundPercentage = (typeof REFUND_PERCENTAGES)[number]
