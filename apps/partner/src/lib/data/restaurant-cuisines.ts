"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { FetchError } from "@medusajs/js-sdk"
import type { MessageCode } from "@dtc/i18n"
import { PARTNER_TOKEN_COOKIE, sdk } from "@lib/config"
import { log } from "@lib/logger"
import { requireCurrentStaff, sessionEndedCode } from "./staff"

export type CuisinesState = {
  error?: MessageCode
  /** The stored choice after a successful save, in the list's order. */
  saved?: string[]
}

/**
 * Saves the signed-in staff member's choice of cuisines for their own
 * Restaurant (#279). The whole choice is sent; the backend refuses a code
 * outside the fixed list. A refusal is returned, never thrown (#252).
 */
export async function changeCuisines(
  _previous: CuisinesState,
  cuisines: string[],
): Promise<CuisinesState> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  let state: CuisinesState
  try {
    const result = await sdk.client.fetch<{ cuisines: string[] }>(
      `/partner/restaurants/${encodeURIComponent(current.restaurant.id)}/cuisines`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: { cuisines },
      },
    )
    state = { saved: result.cuisines }
  } catch (error) {
    const ended = sessionEndedCode(error)
    if (ended) redirect(`/session-ended?code=${ended}`)
    const status = error instanceof FetchError ? error.status : undefined
    if (status === 400) state = { error: "restaurant_cuisine_unknown" }
    else {
      log("upstream.request.failed", {
        route: "/partner/restaurants/:id/cuisines",
        method: "POST",
        status,
      })
      state = { error: "unknown_error" }
    }
  }
  revalidatePath("/overview")
  return state
}
