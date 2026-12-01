import type { MedusaContainer } from "@medusajs/framework/types"
import {
  STATEMENT_NAVIGATION,
  syncFlaggedNavigationWorkflow,
} from "../workflows/operator-sidebar"

/**
 * Restores Earnings (#256) in the shared Admin sidebar after flag removal.
 */
export default async function syncStatementNavigation(
  container: MedusaContainer,
) {
  await syncFlaggedNavigationWorkflow(container).run({
    input: { navigation: STATEMENT_NAVIGATION, isReleased: true },
  })
}

export const config = {
  name: "sync-statement-navigation",
  schedule: "* * * * *",
}
