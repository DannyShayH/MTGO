import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  readOpeningHoursWorkflow,
  saveOpeningHoursWorkflow,
} from "../../../../../workflows/opening-hours"
import type { PutPartnerOpeningHoursBody } from "../../../validators"

/**
 * @oas [get] /partner/restaurants/{id}/opening-hours
 * operationId: GetPartnerOpeningHours
 * summary: Read the own Restaurant's weekly opening hours and revision
 * x-authenticated: true
 * responses:
 *   "200":
 *     description: Revision and periods, in Copenhagen local minutes
 *   "401":
 *     description: Not signed in as Restaurant staff
 *   "404":
 *     description: Another Restaurant or the Feature is not released
 */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const { result } = await readOpeningHoursWorkflow(req.scope).run({
    input: {
      restaurant_id: req.params.id,
      staff_id: req.auth_context.actor_id,
    },
  })
  res.json(result)
}

/**
 * @oas [put] /partner/restaurants/{id}/opening-hours
 * operationId: PutPartnerOpeningHours
 * summary: Replace the own Restaurant's weekly opening hours
 * x-authenticated: true
 * responses:
 *   "200":
 *     description: Saved revision and periods
 *   "400":
 *     description: Invalid periods, with field locations
 *   "409":
 *     description: The supplied revision is stale
 *   "404":
 *     description: Another Restaurant or the Feature is not released
 */
export async function PUT(
  req: AuthenticatedMedusaRequest<PutPartnerOpeningHoursBody>,
  res: MedusaResponse,
) {
  const { result } = await saveOpeningHoursWorkflow(req.scope).run({
    input: {
      restaurant_id: req.params.id,
      staff_id: req.auth_context.actor_id,
      ...req.validatedBody,
    },
  })
  res.json(result)
}
