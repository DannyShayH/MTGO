import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { isOpeningHoursReleased } from "../opening-hours/present-hours"
import { offeredDeliveryTimes } from "../opening-hours/scheduled-delivery"
import { copenhagenParts } from "../shared/copenhagen-time"
import {
  cartVariantIds,
  restaurantsOfVariants,
  type ReviewedCart,
} from "./review-basket"

const readDeliveryTimesStep = createStep(
  "read-delivery-times",
  async ({ cart_id }: { cart_id: string }, { container }) => {
    const now = new Date()
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph(
        {
          entity: "cart",
          fields: ["id", "items.variant_id"],
          filters: { id: cart_id },
        },
        { throwIfKeyNotFound: true },
      )
    const variants = cartVariantIds((data[0] as unknown as ReviewedCart).items)
    const owners = await restaurantsOfVariants(container, variants)
    const ids = new Set(owners.values())
    if (!isOpeningHoursReleased(container) || ids.size !== 1 || ids.has(null))
      return new StepResponse({ server_time: now.toISOString(), times: [] })
    const restaurant = await container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .retrieveRestaurant([...ids][0]!, {
        relations: ["opening_hours_periods"],
      })
    if (!restaurant.is_active || !restaurant.is_open)
      return new StepResponse({ server_time: now.toISOString(), times: [] })
    const times = offeredDeliveryTimes(
      restaurant.opening_hours_periods ?? [],
      now,
    ).map((time) => {
      const local = copenhagenParts(time)
      return {
        at: time.toISOString(),
        label: `${String(local.hour).padStart(2, "0")}:${String(local.minute).padStart(2, "0")}`,
      }
    })
    return new StepResponse({ server_time: now.toISOString(), times })
  },
)

export const readDeliveryTimesWorkflow = createWorkflow(
  "read-delivery-times",
  function (input: { cart_id: string }) {
    return new WorkflowResponse(readDeliveryTimesStep(input))
  },
)
