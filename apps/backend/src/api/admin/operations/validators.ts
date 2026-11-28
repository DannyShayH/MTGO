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
