import type { MedusaContainer } from "@medusajs/framework/types"
import { applyOpeningHoursWorkflow } from "../workflows/opening-hours/apply"

/**
 * Opens and closes active Restaurants from their opening hours (#275). The
 * first tick after a worker starts is the catch-up for boundaries missed
 * while it was down; each tick is bounded, and nothing depends on an
 * in-memory timer. While opening hours are not released it changes nothing.
 */
export default async function applyOpeningHours(container: MedusaContainer) {
  await applyOpeningHoursWorkflow(container).run({ input: {} })
}

export const config = {
  name: "apply-opening-hours",
  schedule: "* * * * *",
}
