import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import {
  listOpenAcceptedOrders,
  type ListOpenOrdersInput,
} from "../open-orders"

/** The Operations page's Open Orders table (#293), one page at a time. */
export const listOpenAcceptedOrdersStep = createStep(
  "list-open-accepted-orders",
  async (input: ListOpenOrdersInput, { container }) =>
    new StepResponse(await listOpenAcceptedOrders(container, input)),
)
