import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { changeOwnRestaurantCuisinesWorkflow } from "../../../../../workflows/restaurant-staff"
import { PostPartnerRestaurantCuisinesBody } from "../../../validators"

/** Staff replace their Restaurant's cuisines (#279); the answer is the stored, ordered choice. */
export async function POST(
  req: AuthenticatedMedusaRequest<PostPartnerRestaurantCuisinesBody>,
  res: MedusaResponse,
) {
  const { result } = await changeOwnRestaurantCuisinesWorkflow(req.scope).run({
    input: {
      restaurant_id: req.params.id,
      staff_id: req.auth_context.actor_id,
      cuisines: req.validatedBody.cuisines,
    },
  })
  res.json(result)
}
