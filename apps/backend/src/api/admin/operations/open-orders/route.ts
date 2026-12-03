import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { listOpenAcceptedOrdersWorkflow } from "../../../../workflows/order-operations"
import type { GetAdminOpenOrdersQuery } from "../validators"

/**
 * The Operations page's Open Orders table (#293): every accepted, unfinished
 * Order across all Restaurants, oldest acceptance first. Documented in
 * `src/api/README.md`.
 */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, GetAdminOpenOrdersQuery>,
  res: MedusaResponse,
) {
  const { result } = await listOpenAcceptedOrdersWorkflow(req.scope).run({
    input: req.validatedQuery,
  })
  res.json(result)
}
