"use server"

import { cookies, headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requestId } from "@dtc/logging"
import { BACKEND_URL, PARTNER_TOKEN_COOKIE } from "@lib/config"
import {
  isUploadablePhoto,
  photoPath,
  photoResultOf,
  type PhotoAction,
  type PhotoKind,
  type PhotoResult,
} from "./photo-request"
import { endedPath, sessionEndedCodeForStatus } from "@lib/session-ended"
import { requireCurrentStaff } from "./staff"

export async function attachPhoto(
  kind: PhotoKind,
  resourceId: string,
  revision: number,
  form: FormData,
  action: PhotoAction = "attach",
): Promise<PhotoResult> {
  const current = await requireCurrentStaff()
  const file = form.get("photo")
  if (action === "attach" && !isUploadablePhoto(file))
    return { error: "photo_invalid" }
  const token = (await cookies()).get(PARTNER_TOKEN_COOKIE)?.value
  const id = requestId((await headers()).get("x-request-id"))
  const content =
    file instanceof File
      ? Buffer.from(await file.arrayBuffer()).toString("base64")
      : undefined
  const path = photoPath(kind, current.restaurant.id, resourceId)
  let response: Response
  try {
    response = await fetch(new URL(path, BACKEND_URL), {
      method: action === "attach" ? "POST" : "DELETE",
      cache: "no-store",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "x-request-id": id,
      },
      body: JSON.stringify({
        request_id: crypto.randomUUID(),
        revision,
        content,
      }),
    })
  } catch {
    return { error: "unknown_error" }
  }
  const endedCode = sessionEndedCodeForStatus(response.status)
  if (endedCode) redirect(endedPath(endedCode))
  const body: unknown = await response.json().catch(() => null)
  const result = photoResultOf({ kind, action, isOk: response.ok, body })
  if (!result.error) revalidatePath(kind === "cover" ? "/overview" : "/menu")
  return result
}
