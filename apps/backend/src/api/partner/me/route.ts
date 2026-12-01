import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { retrieveAuthorizedStaffWorkflow } from "../../../workflows/restaurant-staff"
import { isFeatureReleased } from "../../feature-flag"
import OpeningHoursFeatureFlag from "../../../feature-flags/opening-hours"
import OperationsMonitoringFeatureFlag from "../../../feature-flags/operations-monitoring"

/**
 * The signed-in staff member and their Restaurant, with the backend-owned
 * Features the partner app shows navigation for (ADR-0022).
 */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const { result } = await retrieveAuthorizedStaffWorkflow(req.scope).run({
    input: { staff_id: req.auth_context.actor_id },
  })
  res.json({
    ...result,
    features: {
      opening_hours: isFeatureReleased(req.scope, OpeningHoursFeatureFlag.key),
      operations_monitoring: isFeatureReleased(
        req.scope,
        OperationsMonitoringFeatureFlag.key,
      ),
    },
  })
}
