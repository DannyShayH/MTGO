import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Context } from "@medusajs/framework/types"
import {
  InjectManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils"
import Feedback from "./models/feedback"

/** Aggregation stays in this module, where the rating facts are owned. */
class FeedbackModuleService extends MedusaService({ Feedback }) {
  @InjectManager()
  async statistics(
    range: { from: Date | null; to: Date | null; restaurant_id?: string },
    @MedusaContext() context?: Context,
  ) {
    const manager = context!.manager as EntityManager
    // A null bound leaves that side of the range open.
    const within =
      range.from || range.to
        ? {
            ...(range.from && { $gte: range.from }),
            ...(range.to && { $lt: range.to }),
          }
        : null
    const grouped = async (fields: string[]) => {
      const query = manager
        .createQueryBuilder("Feedback", "f")
        .select(fields)
        .where({
          ...(within && { delivered_at: within }),
          // One Restaurant's own view (#249) narrows every grouping.
          ...(range.restaurant_id && { restaurant_id: range.restaurant_id }),
          deleted_at: null,
        })
        .groupBy(fields)
      return query
        .getKnexQuery()
        .count({ count: "f.id" }) as unknown as Promise<
        Record<string, unknown>[]
      >
    }
    // A Restaurant's own view reads only its food ratings (ADR-0008).
    const [restaurants, agents, experience] = await Promise.all([
      grouped(["restaurant_id", "food_rating"]),
      range.restaurant_id ? [] : grouped(["agent_id", "agent_rating"]),
      range.restaurant_id ? [] : grouped(["experience_rating"]),
    ])
    return { restaurants, agents, experience }
  }

  /**
   * The platform's experience ratings in a period, grouped by rating: the
   * `experience` grouping of `statistics` alone, in one query, for a read
   * that needs no other rating (#330).
   */
  @InjectManager()
  async experienceRatings(
    range: { from: Date; to: Date },
    @MedusaContext() context?: Context,
  ): Promise<{ experience_rating: number; count: string }[]> {
    const manager = context!.manager as EntityManager
    const rows = await manager
      .getKnex()("feedback")
      .whereNull("deleted_at")
      .where("delivered_at", ">=", range.from)
      .where("delivered_at", "<", range.to)
      .select("experience_rating")
      .count({ count: "*" })
      .groupBy("experience_rating")
    return rows as unknown as { experience_rating: number; count: string }[]
  }

  /**
   * The listed Restaurants' food ratings since `from`, grouped by Restaurant
   * and rating in one query (#284). Only `food_rating` is read: the public
   * rating never includes the experience or agent rating.
   */
  @InjectManager()
  async foodRatings(
    filter: { restaurant_ids: string[]; from: Date; to: Date },
    @MedusaContext() context?: Context,
  ): Promise<Record<string, unknown>[]> {
    if (!filter.restaurant_ids.length) return []
    const manager = context!.manager as EntityManager
    const fields = ["restaurant_id", "food_rating"]
    return manager
      .createQueryBuilder("Feedback", "f")
      .select(fields)
      .where({
        restaurant_id: { $in: filter.restaurant_ids },
        delivered_at: { $gte: filter.from, $lt: filter.to },
        deleted_at: null,
      })
      .groupBy(fields)
      .getKnexQuery()
      .count({ count: "f.id" }) as unknown as Promise<Record<string, unknown>[]>
  }
}

export default FeedbackModuleService
