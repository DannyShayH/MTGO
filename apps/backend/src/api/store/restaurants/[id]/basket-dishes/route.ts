import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { readBasketDishesWorkflow } from "../../../../../workflows/menu"
import type { GetStoreBasketDishesQuery } from "../../validators"

/**
 * The current names and photos of the basket's dishes (#285), without the
 * whole menu: the cart dropdown and the checkout summary show only these.
 */
export async function GET(
  req: MedusaRequest<unknown, GetStoreBasketDishesQuery>,
  res: MedusaResponse,
) {
  const { result } = await readBasketDishesWorkflow(req.scope).run({
    input: {
      restaurant_id: req.params.id,
      variant_ids: req.validatedQuery.variant_id as string[],
    },
  })
  // A renamed dish or a new photo must show on the next fetch.
  res.setHeader("Cache-Control", "no-store")
  res.json(result)
}
