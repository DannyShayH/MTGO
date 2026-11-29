import { model } from "@medusajs/framework/utils"

/** A stored month is always finalized; provisional months are never stored. */
export const BONUS_MONTH_STATUSES = ["finalized"] as const

/**
 * One finalized Bonus month (spec #53 §4): its cut-off, the time it was
 * actually finalized, the #52 funding inputs it used, the pool and how it was
 * shared, the Carried loss in and out and any #52 evidence warning. Amounts
 * are exact decimals in DKK. Unique per month and never
 * updated or deleted; a later correction is a separate, linked record
 * (ADR-0014).
 */
const BonusMonth = model
  .define("bonus_month", {
    id: model.id({ prefix: "bmonth" }).primaryKey(),
    /** The Copenhagen month, `YYYY-MM`. */
    month: model.text(),
    status: model.enum([...BONUS_MONTH_STATUSES]).default("finalized"),
    /** Only finance facts and Feedback recorded before it count. */
    cut_off_at: model.dateTime(),
    finalized_at: model.dateTime(),
    commission: model.bigNumber(),
    reversals: model.bigNumber(),
    compensation: model.bigNumber(),
    /** The previous month's Carried loss out; zero for the first bonus month. */
    carried_loss_in: model.bigNumber(),
    /** Funding less the Carried loss in. */
    balance: model.bigNumber(),
    /** 20% of a positive balance; none for a zero or negative one. */
    pool: model.bigNumber().nullable(),
    all_points: model.bigNumber(),
    /** The exact pool divided by all points; none without pool or points. */
    dkk_per_point: model.bigNumber().nullable(),
    total_awarded: model.bigNumber(),
    retained_remainder: model.bigNumber(),
    /** What a negative balance carries to the next month; zero otherwise. */
    carried_loss_out: model.bigNumber(),
    /**
     * The #52 evidence that was incomplete at the cut-off, by problem code
     * and count; none when it was complete. The month still finalizes.
     */
    evidence_warning: model.json().nullable(),
  })
  .indexes([{ on: ["month"], unique: true }])

export default BonusMonth
