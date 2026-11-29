import { model } from "@medusajs/framework/utils"

/**
 * One Delivery agent's Bonus award for a finalized month (spec #53 §4): the
 * points and delivered Orders it rests on and the amount, rounded down to
 * DKK 0.01 and possibly DKK 0.00. Unique per month and agent, written with
 * its month and never updated or deleted.
 */
const BonusAward = model
  .define("bonus_award", {
    id: model.id({ prefix: "baward" }).primaryKey(),
    month: model.text(),
    /** The Delivery module's agent; no link, so ending access keeps the award. */
    agent_id: model.text(),
    points: model.bigNumber(),
    delivery_count: model.number(),
    amount: model.bigNumber(),
  })
  .indexes([
    { on: ["month", "agent_id"], unique: true },
    { on: ["agent_id", "month"] },
  ])
  .checks([
    { name: "bonus_award_amount_non_negative", expression: "amount >= 0" },
  ])

export default BonusAward
