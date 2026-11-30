import { z } from "@medusajs/framework/zod"

/** A page of Bonus months, newest first: twelve by default. */
export const GetAdminAgentBonusesSchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(24).default(12),
  offset: z.coerce.number().int().min(0).default(0),
})
export type GetAdminAgentBonusesQuery = z.infer<
  typeof GetAdminAgentBonusesSchema
>
