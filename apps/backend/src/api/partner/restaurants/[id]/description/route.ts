import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { changeOwnRestaurantDescriptionWorkflow } from "../../../../../workflows/restaurant-staff"
import { PostPartnerRestaurantDescriptionBody } from "../../../validators"

/**
 * @oas [post] /partner/restaurants/{id}/description
 * operationId: PostPartnerRestaurantDescription
 * summary: Set the own Restaurant's descriptions
 * description: Replaces the signed-in staff member's own Restaurant's Danish and English descriptions (#284), which Customers read under its name on the menu. Each is trimmed plain text of at most 160 characters without line breaks; null or blank clears it. A change is recorded in the Restaurant's history.
 * x-authenticated: true
 * parameters:
 *   - name: id
 *     in: path
 *     required: true
 *     schema:
 *       type: string
 *     description: The staff member's own Restaurant.
 * responses:
 *   "200":
 *     description: The stored descriptions, each a string or null
 *   "400":
 *     description: restaurant_description_too_long or restaurant_description_invalid
 *   "401":
 *     description: Not signed in as Restaurant staff
 *   "404":
 *     description: Another Restaurant
 */
export async function POST(
  req: AuthenticatedMedusaRequest<PostPartnerRestaurantDescriptionBody>,
  res: MedusaResponse,
) {
  const { result } = await changeOwnRestaurantDescriptionWorkflow(
    req.scope,
  ).run({
    input: {
      restaurant_id: req.params.id,
      staff_id: req.auth_context.actor_id,
      description_da: req.validatedBody.description_da,
      description_en: req.validatedBody.description_en,
    },
  })
  res.json(result)
}
