import { isPhotoErrorCode, type PhotoErrorCode } from "@dtc/i18n"
import { bodyField } from "./body-field.ts"

/** A dish's photo or the Restaurant's cover. */
export type PhotoKind = "dish" | "cover"
export type PhotoAction = "attach" | "remove"
export type PhotoResult = {
  error?: PhotoErrorCode
  url?: string | null
  revision?: number
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** Whether a form entry is a file the backend may accept; it checks the content. */
export const isUploadablePhoto = (
  entry: FormDataEntryValue | null,
): entry is File =>
  entry instanceof File && entry.size > 0 && entry.size <= MAX_PHOTO_BYTES

/** The backend route that attaches or removes a photo. */
export function photoPath(
  kind: PhotoKind,
  restaurantId: string,
  dishId: string,
): string {
  const restaurant = `/partner/restaurants/${encodeURIComponent(restaurantId)}`
  return kind === "cover"
    ? `${restaurant}/cover`
    : `${restaurant}/dishes/${encodeURIComponent(dishId)}/photo`
}

/** What the form shows for the backend's answer to a photo request. */
export function photoResultOf({
  kind,
  action,
  isOk,
  body,
}: {
  kind: PhotoKind
  action: PhotoAction
  isOk: boolean
  body: unknown
}): PhotoResult {
  if (!isOk) {
    const code = bodyField(body, "code")
    return { error: isPhotoErrorCode(code) ? code : "unknown_error" }
  }
  const photo = bodyField(body, kind === "cover" ? "cover" : "photo") as
    { url: string | null; revision: number } | null | undefined
  // An attached photo has an address; only a removed one has none.
  if (!photo || (action === "attach" && !photo.url))
    return { error: "unknown_error" }
  return { url: photo.url, revision: photo.revision }
}
