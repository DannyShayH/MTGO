import type { MedusaContainer } from "@medusajs/framework/types"
import {
  AGENT_BONUS_NAVIGATION,
  syncFlaggedNavigationWorkflow,
} from "../workflows/operator-sidebar"

/**
 * Restores Agent bonuses (#241) in the shared Admin sidebar after flag
 * removal (#283).
 */
export default async function syncAgentBonusNavigation(
  container: MedusaContainer,
) {
  await syncFlaggedNavigationWorkflow(container).run({
    input: { navigation: AGENT_BONUS_NAVIGATION, isReleased: true },
  })
}

export const config = {
  name: "sync-agent-bonus-navigation",
  schedule: "* * * * *",
}
