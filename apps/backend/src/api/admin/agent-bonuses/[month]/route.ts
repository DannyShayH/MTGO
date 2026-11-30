import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { retrieveAdminAgentBonusWorkflow } from "../../../../workflows/agent-bonus/admin-read"

/** One Bonus month's evidence and each agent's figures (#241). Read-only. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const { result } = await retrieveAdminAgentBonusWorkflow(req.scope).run({
    input: { month: req.params.month },
  })
  res.json(result)
}
