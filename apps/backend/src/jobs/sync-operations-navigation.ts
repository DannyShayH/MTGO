import type { MedusaContainer } from "@medusajs/framework/types"
import {
  OPERATIONS_NAVIGATION,
  OPERATIONS_RELEASED_ORDER,
  syncFlaggedNavigationWorkflow,
} from "../workflows/operator-sidebar"

/**
 * Restores Operations (#259) in the shared Admin sidebar after flag removal
 * (#282), directly under Search as the operator's first stop.
 */
export default async function syncOperationsNavigation(
  container: MedusaContainer,
) {
  await syncFlaggedNavigationWorkflow(container).run({
    input: {
      navigation: OPERATIONS_NAVIGATION,
      isReleased: true,
      releasedOrder: OPERATIONS_RELEASED_ORDER,
    },
  })
}

export const config = {
  name: "sync-operations-navigation",
  schedule: "* * * * *",
}
