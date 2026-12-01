import { z } from "@medusajs/framework/zod"
import {
  AGENT_ORDERS,
  MONTH_ORDERS,
  MONTH_STATUSES,
} from "../../../workflows/agent-bonus/admin-table"

/** Each column, ascending, or descending with a leading `-`. */
const orderOf = <Column extends string>(columns: readonly Column[]) =>
  z.enum([...columns, ...columns.map((column) => `-${column}` as const)] as [
    Column | `-${Column}`,
    ...(Column | `-${Column}`)[],
  ])

/**
 * A page of Bonus months: newest first by default, sorted by a column (`-`
 * for descending) and filtered by any of the statuses (comma-separated).
 * Twelve by default, up to 120.
 */
export const GetAdminAgentBonusesSchema = z.strictObject({
  order: orderOf(MONTH_ORDERS).default("-month"),
  status: z
    .string()
    .transform((value) => [...new Set(value.split(","))])
    .pipe(z.array(z.enum(MONTH_STATUSES)).min(1))
    .optional(),
  // Up to ten years: the Admin reads every month once and arranges them.
  limit: z.coerce.number().int().min(1).max(120).default(12),
  offset: z.coerce.number().int().min(0).default(0),
})
export type GetAdminAgentBonusesQuery = z.infer<
  typeof GetAdminAgentBonusesSchema
>

/**
 * One month's agents: most points first by default, searched by name (or
 * ID), filtered by whether they earned an amount and by a minimum number of
 * deliveries, and paged. The month's evidence always covers them all.
 */
export const GetAdminAgentBonusMonthSchema = z.strictObject({
  order: orderOf(AGENT_ORDERS).default("-points"),
  q: z.string().trim().max(200).optional(),
  earned: z.enum(["amount", "none"]).optional(),
  min_deliveries: z.coerce.number().int().min(0).max(10000).optional(),
  // Up to a whole month: the Admin arranges its agents in the browser.
  limit: z.coerce.number().int().min(1).max(1000).default(20),
  offset: z.coerce.number().int().min(0).default(0),
})
export type GetAdminAgentBonusMonthQuery = z.infer<
  typeof GetAdminAgentBonusMonthSchema
>
