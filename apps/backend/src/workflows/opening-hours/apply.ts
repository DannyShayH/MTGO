import { createLogRecord } from "@dtc/logging"
import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { restaurantLock } from "../restaurants/restaurant-lock"
import { historyEntryId, type HistoryKind } from "../restaurants/steps/history"
import { isOpeningHoursReleased } from "./present-hours"
import {
  changeByHandInForce,
  decideSavedHoursChange,
  decideScheduledChange,
  latestBoundaryAtOrBefore,
  type ApplyDecision,
} from "./schedule"

/** How many scheduled changes one tick applies; the rest apply on the next tick. */
export const MAX_CHANGES_PER_TICK = 200

/** History kinds that hold a Restaurant's state until the next boundary; a description change does not. */
const STATE_KINDS: HistoryKind[] = [
  "opened",
  "closed",
  "activated",
  "deactivated",
]

type RestaurantDecision = {
  restaurant_id: string
  is_open: boolean
  decision: ApplyDecision
}

/**
 * Decides every Restaurant matching `filters` at `now` in three reads: the
 * Restaurants with their hours, then only the History entries at or after
 * the earliest of their latest boundaries, which is all the decision needs.
 */
async function decideRestaurants(
  service: RestaurantModuleService,
  filters: { id: string } | { is_active: true },
  now: Date,
): Promise<RestaurantDecision[]> {
  const restaurants = (
    await service.listRestaurants(filters, {
      select: ["id", "is_active", "is_open", "opening_hours_settled_at"],
      relations: ["opening_hours_periods"],
      take: null,
    })
  ).filter((restaurant) => restaurant.opening_hours_periods?.length)
  const boundaries = restaurants.flatMap((restaurant) => {
    const boundary = latestBoundaryAtOrBefore(
      restaurant.opening_hours_periods,
      now,
    )
    return boundary ? [boundary.at] : []
  })
  if (!boundaries.length) return []
  const since = new Date(Math.min(...boundaries.map((at) => at.getTime())))
  const latest = new Map<string, Date>()
  for (const entry of await service.listRestaurantHistoryEntries(
    {
      restaurant_id: restaurants.map(({ id }) => id),
      kind: STATE_KINDS,
      occurred_at: { $gte: since },
    },
    { select: ["restaurant_id", "occurred_at"], take: null },
  )) {
    const at = new Date(entry.occurred_at)
    const known = latest.get(entry.restaurant_id)
    if (!known || at > known) latest.set(entry.restaurant_id, at)
  }
  return restaurants.map((restaurant) => ({
    restaurant_id: restaurant.id,
    is_open: restaurant.is_open,
    decision: decideScheduledChange(
      {
        periods: restaurant.opening_hours_periods,
        is_active: restaurant.is_active,
        is_open: restaurant.is_open,
        latest_entry_at: latest.get(restaurant.id) ?? null,
        settled_at: settledAt(restaurant),
      },
      now,
    ),
  }))
}

const settledAt = (restaurant: { opening_hours_settled_at: Date | null }) =>
  restaurant.opening_hours_settled_at
    ? new Date(restaurant.opening_hours_settled_at)
    : null

/** One Restaurant's newest History entry of opening or participation. */
async function latestStateEntry(
  service: RestaurantModuleService,
  restaurant_id: string,
) {
  const [latest] = await service.listRestaurantHistoryEntries(
    { restaurant_id, kind: STATE_KINDS },
    {
      select: ["occurred_at", "actor_type"],
      order: { occurred_at: "DESC" },
      take: 1,
    },
  )
  return latest
}

/**
 * Whether a change by hand holds one Restaurant at `now` under the hours it
 * has now. A save asks before it replaces the hours, so new hours that put a
 * boundary between that change and `now` do not undo it (spec decision 3).
 */
export async function isChangeByHandInForce(
  container: MedusaContainer,
  restaurant_id: string,
  now: Date,
): Promise<boolean> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const restaurant = await service.retrieveRestaurant(restaurant_id, {
    select: ["id", "opening_hours_settled_at"],
    relations: ["opening_hours_periods"],
  })
  const latest = await latestStateEntry(service, restaurant_id)
  return changeByHandInForce(
    {
      periods: restaurant.opening_hours_periods ?? [],
      latest_entry: latest
        ? {
            occurred_at: new Date(latest.occurred_at),
            by_opening_hours: latest.actor_type === "opening_hours",
          }
        : null,
      settled_at: settledAt(restaurant),
    },
    now,
  )
}

export type AppliedChange = {
  restaurant_id: string
  change: "open" | "closed"
  /** Restores the opening before the change. */
  previous_is_open: boolean
  entry_id: string
}

/**
 * Makes a decided change: sets `is_open` and records a History entry at
 * `now`, so a second run at the same time finds it after the boundary and
 * changes nothing.
 */
async function applyDecided(
  service: RestaurantModuleService,
  decided: RestaurantDecision | undefined,
  now: Date,
): Promise<AppliedChange | null> {
  if (!decided || decided.decision.change === "none") return null
  const { restaurant_id } = decided
  const change = decided.decision.change
  const entry_id = historyEntryId()
  const applied = await service.applyScheduledChange({
    restaurant_id,
    is_open: change === "open",
    entry_id,
    occurred_at: now,
  })
  if (!applied) return null
  return {
    restaurant_id,
    change,
    previous_is_open: decided.is_open,
    entry_id,
  }
}

/**
 * Applies the hours to one Restaurant at `now`, as a tick does: only a
 * boundary newer than its latest History entry. The caller holds the
 * Restaurant's lock, so the state is reread and decided under it.
 */
export async function applyOpeningHoursTo(
  container: MedusaContainer,
  restaurant_id: string,
  now: Date,
): Promise<AppliedChange | null> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const [decided] = await decideRestaurants(service, { id: restaurant_id }, now)
  return await applyDecided(service, decided, now)
}

/**
 * Applies just-saved hours to one Restaurant at `now` when no change by hand
 * is in force under the old hours (#298): it takes the state the saved hours
 * say, whatever changes the old hours made after the latest boundary, unless
 * a change by hand since that boundary holds it. The caller holds the lock.
 */
export async function applySavedOpeningHoursTo(
  container: MedusaContainer,
  restaurant_id: string,
  now: Date,
): Promise<AppliedChange | null> {
  const service = container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
  const restaurant = await service.retrieveRestaurant(restaurant_id, {
    select: ["id", "is_active", "is_open"],
    relations: ["opening_hours_periods"],
  })
  const latest = await latestStateEntry(service, restaurant_id)
  const decision = decideSavedHoursChange(
    {
      periods: restaurant.opening_hours_periods ?? [],
      is_active: restaurant.is_active,
      is_open: restaurant.is_open,
      by_hand_at:
        latest && latest.actor_type !== "opening_hours"
          ? new Date(latest.occurred_at)
          : null,
    },
    now,
  )
  return await applyDecided(
    service,
    { restaurant_id, is_open: restaurant.is_open, decision },
    now,
  )
}

/** Compensation of an applied change: the previous opening, and no History entry. */
export async function undoAppliedChange(
  container: MedusaContainer,
  applied: AppliedChange | null | undefined,
) {
  if (!applied) return
  await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .undoScheduledChange({
      restaurant_id: applied.restaurant_id,
      is_open: applied.previous_is_open,
      entry_id: applied.entry_id,
    })
}

/**
 * Applies the hours to every active Restaurant with opening hours (spec
 * decision 4). The cheap unlocked decision picks the Restaurants that need a
 * change; each is then decided again and changed under its own lock, which
 * staff opening and closing, activation and saving hours also take. Each
 * change commits on its own, so one Restaurant failing is logged and retried
 * on the next tick instead of failing the tick, which would undo the
 * changes already made for the others. Nothing changes while opening hours
 * are not released.
 */
const applyOpeningHoursStep = createStep(
  "apply-opening-hours",
  async (input: { now?: string }, { container }) => {
    if (!isOpeningHoursReleased(container))
      return new StepResponse(
        { opened: 0, closed: 0, failed: 0 },
        [] as AppliedChange[],
      )
    const now = input.now ? new Date(input.now) : new Date()
    const service =
      container.resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    const due = (await decideRestaurants(service, { is_active: true }, now))
      .filter(({ decision }) => decision.change !== "none")
      .slice(0, MAX_CHANGES_PER_TICK)
    const locking = container.resolve(Modules.LOCKING)
    const tally = { opened: 0, closed: 0, failed: 0 }
    const changes: AppliedChange[] = []
    for (const { restaurant_id } of due) {
      const lock = restaurantLock(restaurant_id)
      try {
        const applied = await locking.execute(
          lock.key,
          () => applyOpeningHoursTo(container, restaurant_id, now),
          { timeout: lock.timeout, expire: lock.ttl },
        )
        if (applied) changes.push(applied)
        if (applied?.change === "open") tally.opened++
        if (applied?.change === "closed") tally.closed++
      } catch (error) {
        tally.failed++
        const record = createLogRecord("backend", "request.failed", {
          restaurant_id,
          err: error,
        })
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .log(record.level, record.msg, record)
      }
    }
    return new StepResponse(tally, changes)
  },
  async (changes, { container }) => {
    for (const applied of changes ?? [])
      await undoAppliedChange(container, applied)
  },
)

/** One tick of automatic opening and closing, at an optional `now` for tests. */
export const applyOpeningHoursWorkflow = createWorkflow(
  "apply-opening-hours",
  function (input: { now?: string }) {
    return new WorkflowResponse(applyOpeningHoursStep(input))
  },
)
