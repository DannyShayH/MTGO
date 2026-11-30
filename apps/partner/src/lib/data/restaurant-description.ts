"use server"

import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { FetchError } from "@medusajs/js-sdk"
import { isMessageCode, type MessageCode } from "@dtc/i18n"
import { PARTNER_TOKEN_COOKIE, sdk } from "@lib/config"
import { log } from "@lib/logger"
import { requireCurrentStaff, sessionEndedCode } from "./staff"

export type RestaurantDescription = {
  description_da: string | null
  description_en: string | null
}

export type DescriptionState = {
  error?: MessageCode
  /** The stored texts after a successful save, trimmed, `null` when blank. */
  saved?: RestaurantDescription
}

const REFUSALS: MessageCode[] = [
  "restaurant_description_too_long",
  "restaurant_description_invalid",
]

/**
 * Saves the signed-in staff member's Danish and English descriptions for
 * their own Restaurant (#284). Both texts are sent; a blank one clears it.
 * The backend checks the length and line breaks; a refusal is returned,
 * never thrown (#252).
 */
export async function changeDescription(
  _previous: DescriptionState,
  description: RestaurantDescription,
): Promise<DescriptionState> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  let state: DescriptionState
  try {
    const saved = await sdk.client.fetch<RestaurantDescription>(
      `/partner/restaurants/${encodeURIComponent(current.restaurant.id)}/description`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: description,
      },
    )
    state = { saved }
  } catch (error) {
    const ended = sessionEndedCode(error)
    if (ended) redirect(`/session-ended?code=${ended}`)
    const status = error instanceof FetchError ? error.status : undefined
    const code = error instanceof FetchError ? error.message : undefined
    if (status === 400 && isMessageCode(code) && REFUSALS.includes(code))
      state = { error: code }
    else {
      log("upstream.request.failed", {
        route: "/partner/restaurants/:id/description",
        method: "POST",
        status,
      })
      state = { error: "unknown_error" }
    }
  }
  revalidatePath("/overview")
  return state
}
