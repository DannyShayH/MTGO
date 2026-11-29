import { model } from "@medusajs/framework/utils"

/**
 * One delivered Order counted in a finalized month's Bonus award (spec #53
 * §5): the facts and points its explanation shows, as finalization scored
 * them. Its amount is its points at the month's stored DKK per point, so the
 * explanation never changes when delivery, Feedback or finance facts do.
 * Written with its month and award and never updated or deleted.
 */
const BonusDelivery = model
  .define("bonus_delivery", {
    id: model.id({ prefix: "bdeliv" }).primaryKey(),
    month: model.text(),
    /** The Delivery module's agent; no link, so ending access keeps it. */
    agent_id: model.text(),
    /** The Delivery module's intended delivery; no link, as for the agent. */
    delivery_id: model.text(),
    order_reference: model.number(),
    handover_at: model.dateTime(),
    picked_up_at: model.dateTime(),
    /** The purchased food value excluding VAT, in DKK. */
    food_value: model.bigNumber(),
    time_bonus: model.boolean(),
    rating_bonus: model.boolean(),
    points: model.bigNumber(),
  })
  .indexes([
    { on: ["month", "delivery_id"], unique: true },
    { on: ["agent_id", "month"] },
  ])

export default BonusDelivery
