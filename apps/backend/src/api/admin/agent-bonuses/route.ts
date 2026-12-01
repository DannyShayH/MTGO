import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { listAdminAgentBonusesWorkflow } from "../../../workflows/agent-bonus/admin-read"
import type { GetAdminAgentBonusesQuery } from "./validators"

/** Every Bonus month, newest first unless sorted, with its funding evidence (#241, #289). Read-only. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, GetAdminAgentBonusesQuery>,
  res: MedusaResponse,
) {
  const { result } = await listAdminAgentBonusesWorkflow(req.scope).run({
    input: req.validatedQuery,
  })
  res.json(result)
}
