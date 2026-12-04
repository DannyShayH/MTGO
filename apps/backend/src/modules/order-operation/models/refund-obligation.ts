import { model } from "@medusajs/framework/utils"

export const REFUND_OUTCOMES = ["pending", "failed", "succeeded"] as const
export type RefundOutcome = (typeof REFUND_OUTCOMES)[number]

/**
 * The refund a cancellation owes the Customer (#143): a Full refund, or the
 * Partial refund of an operator's cancellation (#293). It
 * is committed with the cancellation, before the provider is contacted, and
 * never depends on the provider's refund row, which a failure soft-deletes.
 * One per Order: a repeated cancellation never owes a second refund. Every
 * attempt reuses `idempotency_key`, so the provider moves the money once.
 */
const RefundObligation = model
  .define("refund_obligation", {
    id: model.id({ prefix: "refob" }).primaryKey(),
    order_id: model.text(),
    payment_id: model.text(),
    /** Captured minus already refunded at cancellation, incl. VAT, in Medusa's monetary units. */
    amount: model.bigNumber(),
    currency_code: model.text(),
    /**
     * An operator's Partial refund (#293; ADR-0025): the share refunded (25,
     * 50 or 75) and the rest of what was still refundable, retained, incl.
     * VAT. Both null for a Full refund.
     */
    refund_percentage: model.number().nullable(),
    retained_amount: model.bigNumber().nullable(),
    /**
     * What the Customer paid, shown beside a Partial refund (#312): the
     * payment's captures at cancellation, incl. VAT, before any earlier
     * refund. Recorded once and never changed; null for a Full refund.
     */
    paid_amount: model.bigNumber().nullable(),
    idempotency_key: model.text(),
    status: model.enum([...REFUND_OUTCOMES]).default("pending"),
    attempt_count: model.number().default(0),
    last_attempted_at: model.dateTime().nullable(),
    /** A safe classification of the last failure, never a provider message. */
    failure_code: model.text().nullable(),
    /** The provider refund verified as succeeded, and when. */
    refund_id: model.text().nullable(),
    succeeded_at: model.dateTime().nullable(),
  })
  .indexes([
    { on: ["order_id"], unique: true },
    { on: ["idempotency_key"], unique: true },
    // Open refunds by status (the recovery sweep), and for the Refunds page
    // (#198) the longest owed first within each status.
    { on: ["status", "created_at", "id"] },
  ])

export default RefundObligation
