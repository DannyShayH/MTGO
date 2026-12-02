"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { FetchError } from "@medusajs/js-sdk"
import { BACKEND_URL, PARTNER_TOKEN_COOKIE, sdk } from "@lib/config"
import { log } from "@lib/logger"
import { openingHoursSaveBody } from "@lib/opening-hours-save-body"
import { requireCurrentStaff } from "./staff"

export type Period = { weekday: number; opens_at: number; closes_at: number }
export type Week = { revision: number; periods: Period[] }
export type Problem = {
  weekday: number
  period: number
  code:
    | "invalid_time"
    | "invalid_weekday"
    | "equal_times"
    | "overlap"
    | "too_many_periods"
}

const route = "/partner/restaurants/:id/opening-hours"

export async function readOpeningHours(): Promise<Week | null> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  try {
    return await sdk.client.fetch<Week>(
      `/partner/restaurants/${encodeURIComponent(current.restaurant.id)}/opening-hours`,
      { headers: { authorization: `Bearer ${token}` }, cache: "no-store" },
    )
  } catch (error) {
    const status = error instanceof FetchError ? error.status : undefined
    if (status === 404) return null
    log("upstream.request.failed", { route, method: "GET", status })
    throw new Error("Failed to load opening hours")
  }
}

export async function saveOpeningHours(week: Week): Promise<{
  week?: Week
  problems?: Problem[]
  stale?: boolean
  error?: boolean
}> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  // The SDK discards response fields needed to identify invalid periods.
  const response = await fetch(
    `${BACKEND_URL}/partner/restaurants/${encodeURIComponent(current.restaurant.id)}/opening-hours`,
    {
      method: "PUT",
      cache: "no-store",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: openingHoursSaveBody(week),
    },
  ).catch(() => null)
  if (!response) {
    log("upstream.request.failed", { route, method: "PUT" })
    return { error: true }
  }
  if (response.ok) {
    // Saving applies the hours at once, which may open or close the Restaurant (#275).
    revalidatePath("/overview")
    return { week: await response.json() }
  }
  if (response.status === 409) return { stale: true }
  if (response.status === 400)
    return { problems: (await response.json()).problems ?? [], error: true }
  log("upstream.request.failed", {
    route,
    method: "PUT",
    status: response.status,
  })
  return { error: true }
}
