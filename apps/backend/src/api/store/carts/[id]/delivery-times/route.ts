import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { readDeliveryTimesWorkflow } from "../../../../../workflows/carts/delivery-times"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { result } = await readDeliveryTimesWorkflow(req.scope).run({
    input: { cart_id: req.params.id },
  })
  res.setHeader("Cache-Control", "no-store")
  res.json(result)
}
