import type { MedusaContainer } from "@medusajs/framework/types"
import { finalizeAgentBonusesWorkflow } from "../workflows/agent-bonus/finalize"

/**
 * The daily Bonus finalization (spec #53 §4): every month whose 8th has
 * passed at 00:00 Copenhagen time is finalized once, oldest first, so a
 * missed day is caught up on the next run; later runs return the stored
 * result. It runs whether or not the `agent_bonus` flag is on, so
 * release timing never changes earned awards (ADR-0022).
 */
export default async function finalizeAgentBonuses(container: MedusaContainer) {
  await finalizeAgentBonusesWorkflow(container).run({
    input: { now: new Date() },
  })
}

export const config = {
  name: "finalize-agent-bonuses",
  // Daily, shortly after midnight UTC: 01:05 or 02:05 in Copenhagen.
  schedule: "5 0 * * *",
}
