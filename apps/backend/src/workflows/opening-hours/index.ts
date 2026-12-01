import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import RestaurantModuleService from "../../modules/restaurant/service"
import {
  validateOpeningHours,
  type OpeningHoursPeriod,
} from "../../modules/restaurant/opening-hours"
import { restaurantLock } from "../restaurants/restaurant-lock"
import { retrieveAuthorizedStaffStep } from "../restaurant-staff/steps/retrieve-authorized-staff"
import { assertOwnRestaurantStep } from "../restaurant-staff/steps/own-restaurant"
import { withResponseFields } from "../common/response-fields"

const readOpeningHoursStep = createStep(
  "read-opening-hours",
  async (input: { restaurant_id: string }, { container }) => {
    const service =
      container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    const restaurant = await service.retrieveRestaurant(input.restaurant_id)
    const rows = await service.listOpeningHoursPeriods(
      { restaurant_id: input.restaurant_id },
      { take: null, order: { weekday: "ASC", opens_at: "ASC" } },
    )
    return new StepResponse({
      revision: restaurant.opening_hours_revision,
      periods: rows.map(({ weekday, opens_at, closes_at }) => ({
        weekday,
        opens_at,
        closes_at,
      })),
    })
  },
)

const saveOpeningHoursStep = createStep(
  "save-opening-hours",
  async (
    input: {
      restaurant_id: string
      staff_id: string
      revision: number
      periods: OpeningHoursPeriod[]
    },
    { container },
  ) => {
    const problems = validateOpeningHours(input.periods)
    if (problems.length)
      throw withResponseFields(
        new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "opening_hours_invalid",
          "opening_hours_invalid",
        ),
        { problems },
      )
    const service =
      container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    const { saved, previous } = await service.saveOpeningHours(input)
    return new StepResponse(saved, previous)
  },
  async (previous, { container }) => {
    if (previous)
      await container
        .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        .restoreOpeningHours(previous)
  },
)

export const readOpeningHoursWorkflow = createWorkflow(
  "read-opening-hours",
  function (input: { restaurant_id: string; staff_id: string }) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const scope = transform({ input, current }, ({ input, current }) => ({
      id: input.restaurant_id,
      staff_restaurant_id: current.restaurant.id,
    }))
    assertOwnRestaurantStep(scope)
    const week = readOpeningHoursStep({ restaurant_id: input.restaurant_id })
    releaseLockStep(lock)
    return new WorkflowResponse(week)
  },
)

export const saveOpeningHoursWorkflow = createWorkflow(
  "save-opening-hours",
  function (input: {
    restaurant_id: string
    staff_id: string
    revision: number
    periods: OpeningHoursPeriod[]
  }) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const scope = transform({ input, current }, ({ input, current }) => ({
      id: input.restaurant_id,
      staff_restaurant_id: current.restaurant.id,
    }))
    assertOwnRestaurantStep(scope)
    const saved = saveOpeningHoursStep(input)
    releaseLockStep(lock)
    return new WorkflowResponse(saved)
  },
)
