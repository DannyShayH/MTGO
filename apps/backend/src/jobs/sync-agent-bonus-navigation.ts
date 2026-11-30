import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { IFlagRouter } from "@medusajs/framework/feature-flags"
import AgentBonusFeatureFlag from "../feature-flags/agent-bonus"
import {
  AGENT_BONUS_NAVIGATION,
  syncFlaggedNavigationWorkflow,
} from "../workflows/operator-sidebar"

/**
 * Keeps Agent bonuses (#241) out of the Admin sidebar while agent bonuses
 * are not released, and puts it back once they are (ADR-0022). The first
 * tick after a restart applies the flag Medusa loaded at boot.
 */
export default async function syncAgentBonusNavigation(
  container: MedusaContainer,
) {
  const isReleased = container
    .resolve<IFlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
    .isFeatureEnabled(AgentBonusFeatureFlag.key)
  await syncFlaggedNavigationWorkflow(container).run({
    input: { navigation: AGENT_BONUS_NAVIGATION, isReleased },
  })
}

export const config = {
  name: "sync-agent-bonus-navigation",
  schedule: "* * * * *",
}
