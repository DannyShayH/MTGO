import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { retrieveAdminAgentBonusWorkflow } from "../../../../workflows/agent-bonus/admin-read"
import type { GetAdminAgentBonusMonthQuery } from "../validators"

/** One Bonus month's evidence and a page of its agents' figures (#241, #289). Read-only. */
export async function GET(
  req: AuthenticatedMedusaRequest<unknown, GetAdminAgentBonusMonthQuery>,
  res: MedusaResponse,
) {
  const { result } = await retrieveAdminAgentBonusWorkflow(req.scope).run({
    input: { month: req.params.month, ...req.validatedQuery },
  })
  res.json(result)
}
