import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  cancelAcceptedOrderWorkflow,
  previewOperatorCancellationWorkflow,
} from "../../../../../workflows/order-operations"
import type {
  GetAdminOperatorCancelQuery,
  PostAdminOperatorCancelBody,
} from "../../validators"

/**
 * The refund the confirmation shows before cancelling: the Full refund
 * (#199), or with `refund_percentage` the Partial refund and the amount
 * retained (#293), refused with the cancellation's code when the
 * cancellation would refuse it (#311). Documented in `src/api/README.md`.
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, GetAdminOperatorCancelQuery>,
  res: MedusaResponse,
) {
  const { result } = await previewOperatorCancellationWorkflow(req.scope).run({
    input: {
      order_id: req.params.id,
      refund_percentage: req.validatedQuery.refund_percentage ?? null,
    },
  })
  res.json({ preview: result })
}

/**
 * An operator cancels an accepted, unfinished Order with a full refund
 * (#199), or with a partial refund once preparation started (#293).
 * Documented in `src/api/README.md`.
 */
export async function POST(
  req: AuthenticatedMedusaRequest<PostAdminOperatorCancelBody>,
  res: MedusaResponse,
) {
  const { result } = await cancelAcceptedOrderWorkflow(req.scope).run({
    input: {
      order_id: req.params.id,
      operator_id: req.auth_context.actor_id,
      reason: req.validatedBody.reason,
      refund_percentage: req.validatedBody.refund_percentage ?? null,
    },
  })
  res.json({ cancellation: result })
}
