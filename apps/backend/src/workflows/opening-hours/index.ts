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
import {
  applySavedOpeningHoursTo,
  isChangeByHandInForce,
  undoAppliedChange,
  type AppliedChange,
} from "./apply"
import { isOpeningHoursReleased, partnerNextChange } from "./present-hours"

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
    const periods = rows.map(({ weekday, opens_at, closes_at }) => ({
      weekday,
      opens_at,
      closes_at,
    }))
    return new StepResponse({
      revision: restaurant.opening_hours_revision,
      periods,
      // The change Overview shows, for the hours page too (spec decision 5).
      ...partnerNextChange(
        { ...restaurant, opening_hours_periods: periods },
        new Date(),
      ),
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

/**
 * Whether a change by hand holds the Restaurant under the hours it has before
 * the save; read under the save's lock, before the hours change.
 */
const findChangeByHandInForceStep = createStep(
  "find-change-by-hand-in-force",
  async (input: { restaurant_id: string; now: string }, { container }) =>
    new StepResponse(
      isOpeningHoursReleased(container) &&
        (await isChangeByHandInForce(
          container,
          input.restaurant_id,
          new Date(input.now),
        )),
    ),
)

type SavedHoursEffect =
  | { applied: AppliedChange | null }
  | { restaurant_id: string; previous_settled_at: Date | null }

/**
 * Applies the saved hours at once (spec story 19), under the lock the save
 * holds: shortening today's evening past `now` closes the Restaurant, and
 * extending it past a closing the hours already made opens it (#298). A
 * change by hand in force is left alone until the next boundary (spec
 * decision 3): the save records `now` as settled instead, so a boundary it
 * moved to before `now` never applies. A failure later in the workflow
 * undoes either effect with the save.
 */
const applySavedOpeningHoursStep = createStep(
  "apply-saved-opening-hours",
  async (
    input: {
      restaurant_id: string
      now: string
      change_by_hand_in_force: boolean
    },
    { container },
  ) => {
    // The route answers 404 while the flag is off; this keeps the rule true for any caller.
    if (!isOpeningHoursReleased(container))
      return new StepResponse(undefined, null)
    const now = new Date(input.now)
    if (input.change_by_hand_in_force) {
      const service =
        container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      const { opening_hours_settled_at } = await service.retrieveRestaurant(
        input.restaurant_id,
        { select: ["opening_hours_settled_at"] },
      )
      await service.updateRestaurants({
        id: input.restaurant_id,
        opening_hours_settled_at: now,
      })
      return new StepResponse<undefined, SavedHoursEffect>(undefined, {
        restaurant_id: input.restaurant_id,
        previous_settled_at: opening_hours_settled_at,
      })
    }
    const applied = await applySavedOpeningHoursTo(
      container,
      input.restaurant_id,
      now,
    )
    return new StepResponse<undefined, SavedHoursEffect>(undefined, {
      applied,
    })
  },
  async (effect, { container }) => {
    if (!effect) return
    if ("applied" in effect)
      return await undoAppliedChange(container, effect.applied)
    await container
      .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      .updateRestaurants({
        id: effect.restaurant_id,
        opening_hours_settled_at: effect.previous_settled_at,
      })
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
    /** The moment the saved hours apply at; the server clock when absent. */
    now?: string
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
    // One moment for the whole save, so the check and the apply agree.
    const now = transform(
      { input },
      ({ input }) => input.now ?? new Date().toISOString(),
    )
    const change_by_hand_in_force = findChangeByHandInForceStep({
      restaurant_id: input.restaurant_id,
      now,
    })
    const saved = saveOpeningHoursStep(input)
    applySavedOpeningHoursStep({
      restaurant_id: input.restaurant_id,
      now,
      change_by_hand_in_force,
    })
    releaseLockStep(lock)
    return new WorkflowResponse(saved)
  },
)
