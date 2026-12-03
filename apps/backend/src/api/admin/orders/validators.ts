import { z } from "@medusajs/framework/zod"
import {
  REJECTION_REASON_MAX_LENGTH,
  rejectionNote,
} from "../../../workflows/order-operations/rules"
import { REFUND_PERCENTAGES } from "../../../workflows/order-operations/operator-cancellation-rules"

/**
 * Cancel with partial refund (#293; ADR-0025): 25, 50 or 75; left out means
 * Cancel with full refund. Anything else carries `refund_percentage_invalid`.
 */
const refundPercentage = z
  .custom<(typeof REFUND_PERCENTAGES)[number]>(
    (value) =>
      REFUND_PERCENTAGES.includes(value as (typeof REFUND_PERCENTAGES)[number]),
    "refund_percentage:refund_percentage_invalid",
  )
  .optional()

// Medusa keeps the message only of a custom issue, so a missing, blank or
// non-text reason is one custom check that carries the agreed code, and the
// length limit is a custom check too so `field_too_long` reaches the response.
/**
 * An Operator cancellation (#199) requires a reason, cleaned of control
 * characters and bounded like rejection and deactivation reasons. A reason
 * that is only control characters or whitespace is no reason.
 */
export const PostAdminOperatorCancelSchema = z.strictObject({
  reason: z
    .custom<string>(
      (value) => typeof value === "string" && !!rejectionNote(value),
      "reason:operator_cancellation_reason_required",
    )
    .transform((reason) => rejectionNote(reason) as string)
    .refine(
      (reason) => reason.length <= REJECTION_REASON_MAX_LENGTH,
      "reason:field_too_long",
    ),
  refund_percentage: refundPercentage,
})
export type PostAdminOperatorCancelBody = z.infer<
  typeof PostAdminOperatorCancelSchema
>

/** The preview of the same cancellation (#293): `?refund_percentage=50`. */
export const GetAdminOperatorCancelSchema = z.strictObject({
  refund_percentage: z.preprocess(
    (value) => (typeof value === "string" ? Number(value) : value),
    refundPercentage,
  ),
})
export type GetAdminOperatorCancelQuery = z.infer<
  typeof GetAdminOperatorCancelSchema
>
