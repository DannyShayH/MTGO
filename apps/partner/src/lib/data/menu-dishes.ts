"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { requestId } from "@dtc/logging"
import type { DishErrorCode } from "@dtc/i18n"
import { BACKEND_URL, PARTNER_TOKEN_COOKIE } from "@lib/config"
import {
  dishesPath,
  dishRefusalOf,
  isStaffMenu,
  type CreateDish,
  type DishAvailability,
  type EditDish,
  type StaffDish,
  type StaffMenu,
} from "./dish-request"
import { endedPath, sessionEndedCodeForStatus } from "@lib/session-ended"
import { requireCurrentStaff } from "./staff"
import { log } from "@lib/logger"

export async function dishRequest(
  body?: CreateDish | EditDish,
  dishId?: string,
): Promise<{ menu?: StaffMenu; error?: DishErrorCode; dish?: StaffDish }> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  const id = requestId((await headers()).get("x-request-id"))
  const method = body ? "POST" : "GET"
  let response: Response
  try {
    // As with categories, the server transport preserves the SDK's discarded error codes.
    response = await fetch(
      new URL(dishesPath(current.restaurant.id, dishId), BACKEND_URL),
      {
        method,
        cache: "no-store",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "x-request-id": id,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      },
    )
  } catch {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes",
      method,
    })
    return { error: "unknown_error" }
  }
  const endedCode = sessionEndedCodeForStatus(response.status)
  if (endedCode) redirect(endedPath(endedCode))
  if (!response.ok) {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes",
      method,
      status: response.status,
    })
    return dishRefusalOf(await response.json().catch(() => null))
  }
  const menu: unknown = await response.json().catch(() => undefined)
  if (!isStaffMenu(menu)) {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes",
      method,
    })
    return { error: "unknown_error" }
  }
  if (body) revalidatePath("/menu")
  return { menu }
}

export async function availabilityRequest(
  dishId: string,
  body: DishAvailability,
): Promise<{ dish?: StaffDish; error?: DishErrorCode }> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  const id = requestId((await headers()).get("x-request-id"))
  let response: Response
  try {
    response = await fetch(
      new URL(
        `${dishesPath(current.restaurant.id, dishId)}/availability`,
        BACKEND_URL,
      ),
      {
        method: "POST",
        cache: "no-store",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "x-request-id": id,
        },
        body: JSON.stringify(body),
      },
    )
  } catch {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes/:dish_id/availability",
      method: "POST",
    })
    return { error: "unknown_error" }
  }
  const endedCode = sessionEndedCodeForStatus(response.status)
  if (endedCode) redirect(endedPath(endedCode))
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes/:dish_id/availability",
      method: "POST",
      status: response.status,
    })
    return dishRefusalOf(data)
  }
  if (!data || typeof data !== "object" || !("dish" in data)) {
    log("upstream.request.failed", {
      request_id: id,
      route: "/partner/restaurants/:id/dishes/:dish_id/availability",
      method: "POST",
    })
    return { error: "unknown_error" }
  }
  revalidatePath("/menu")
  return { dish: data.dish as StaffDish }
}

export async function removeDish(
  dishId: string,
  revision: number,
): Promise<{ error?: DishErrorCode }> {
  const current = await requireCurrentStaff()
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  let response: Response
  try {
    response = await fetch(
      new URL(dishesPath(current.restaurant.id, dishId), BACKEND_URL),
      {
        method: "DELETE",
        cache: "no-store",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ revision }),
      },
    )
  } catch {
    return { error: "unknown_error" }
  }
  const endedCode = sessionEndedCodeForStatus(response.status)
  if (endedCode) redirect(endedPath(endedCode))
  if (!response.ok) {
    const { error } = dishRefusalOf(await response.json().catch(() => null))
    return { error }
  }
  revalidatePath("/menu")
  revalidatePath("/categories")
  return {}
}
