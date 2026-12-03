import { z } from "@medusajs/framework/zod"
import { OPERATIONS_RANGES } from "../../../workflows/operations-monitoring/volume"

/**
 * All Restaurants by default, or the one an operator chose (#264), over the
 * previous seven days by default or the range chosen (#267).
 */
export const GetAdminOperationsSchema = z.strictObject({
  restaurant_id: z.string().trim().min(1).optional(),
  range: z.enum(OPERATIONS_RANGES).optional(),
})

export type GetAdminOperationsQuery = z.infer<typeof GetAdminOperationsSchema>

/** The Open Orders table (#293): 20 per page by default, like the Refunds page. */
export const GetAdminOpenOrdersSchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type GetAdminOpenOrdersQuery = z.infer<typeof GetAdminOpenOrdersSchema>
