import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import type { UpdateCartWorkflowInputDTO } from "@medusajs/framework/types"
import {
  addShippingMethodToCartWorkflow,
  updateCartWorkflow,
} from "@medusajs/medusa/core-flows"

/** MTOGO's one delivery method, at 0 kr. (`migration-scripts/menu-delivery.ts`). */
export const INCLUDED_DELIVERY_OPTION_NAME = "MTOGO delivery included"

export type CheckoutAddressInput = {
  cart_id: string
  update: Omit<UpdateCartWorkflowInputDTO, "id">
}

/** The included delivery option, or null while delivery is not set up. */
const findIncludedDeliveryStep = createStep(
  "find-included-delivery",
  async (_input: Record<string, never>, { container }) => {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "shipping_option",
        fields: ["id"],
        filters: { name: INCLUDED_DELIVERY_OPTION_NAME },
      })
    return new StepResponse((data[0]?.id as string | undefined) ?? null)
  },
)

/**
 * The checkout's address step in one request (#285): saves the reviewed
 * address, contact, language and review on the cart, through Medusa's cart
 * update and its served-address check (#272), then adds the included
 * delivery method. The storefront used to update, list the options and set
 * the method in three calls. A refused address changes nothing, and a
 * failed delivery method rolls the address back, so the step is redone as a
 * whole. Without delivery set up the address is saved alone.
 */
export const setCheckoutAddressWorkflow = createWorkflow(
  "set-checkout-address",
  function (input: CheckoutAddressInput) {
    updateCartWorkflow.runAsStep({
      input: transform({ input }, ({ input }) => ({
        ...input.update,
        id: input.cart_id,
      })),
    })
    const optionId = findIncludedDeliveryStep({})
    when("included-delivery-set-up", { optionId }, ({ optionId }) =>
      Boolean(optionId),
    ).then(() => {
      addShippingMethodToCartWorkflow.runAsStep({
        input: transform({ input, optionId }, ({ input, optionId }) => ({
          cart_id: input.cart_id,
          options: [{ id: optionId as string }],
        })),
      })
    })
    return new WorkflowResponse(
      transform({ optionId }, ({ optionId }) => ({
        delivery_included: Boolean(optionId),
      })),
    )
  },
)
