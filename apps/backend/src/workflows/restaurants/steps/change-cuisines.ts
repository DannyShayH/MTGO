import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import RestaurantModuleService from "../../../modules/restaurant/service"
import { RESTAURANT_MODULE } from "../../../modules/restaurant"
import { normalizeCuisines } from "../cuisines"

/** Replaces a Restaurant's cuisines with a checked, ordered choice; compensation restores the previous one. */
export const changeRestaurantCuisinesStep = createStep(
  "change-restaurant-cuisines",
  async (
    input: { restaurant_id: string; cuisines: string[] },
    { container },
  ) => {
    const cuisines = normalizeCuisines(input.cuisines)
    const service =
      container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    const previous = await service.retrieveRestaurant(input.restaurant_id, {
      select: ["id", "cuisines"],
    })
    await service.updateRestaurants({ id: input.restaurant_id, cuisines })
    return new StepResponse(
      { cuisines },
      { id: previous.id, cuisines: (previous.cuisines ?? []) as string[] },
    )
  },
  async (previous, { container }) => {
    if (!previous) return
    await container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .updateRestaurants(previous)
  },
)
