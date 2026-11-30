import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import RestaurantModuleService from "../../../modules/restaurant/service"
import { RESTAURANT_MODULE } from "../../../modules/restaurant"
import { normalizeRestaurantDescription } from "../description"

export type RestaurantDescriptions = {
  description_da: string | null
  description_en: string | null
}

/**
 * Replaces both of a Restaurant's descriptions (#284) with checked, trimmed
 * texts; a blank one is cleared. `changed` says whether anything differs from
 * before, so an unchanged save records no history. Compensation restores the
 * previous texts.
 */
export const changeRestaurantDescriptionStep = createStep(
  "change-restaurant-description",
  async (
    input: {
      restaurant_id: string
      description_da?: string | null
      description_en?: string | null
    },
    { container },
  ) => {
    const next: RestaurantDescriptions = {
      description_da: normalizeRestaurantDescription(input.description_da),
      description_en: normalizeRestaurantDescription(input.description_en),
    }
    const service =
      container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    const previous = await service.retrieveRestaurant(input.restaurant_id, {
      select: ["id", "description_da", "description_en"],
    })
    const changed =
      previous.description_da !== next.description_da ||
      previous.description_en !== next.description_en
    if (changed)
      await service.updateRestaurants({ id: input.restaurant_id, ...next })
    return new StepResponse(
      { ...next, changed },
      changed
        ? {
            id: previous.id,
            description_da: previous.description_da,
            description_en: previous.description_en,
          }
        : undefined,
    )
  },
  async (previous, { container }) => {
    if (!previous) return
    await container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .updateRestaurants(previous)
  },
)
