import type {
  IFileModuleService,
  MedusaContainer,
} from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { RESTAURANT_MODULE } from "../../modules/restaurant"
import type RestaurantModuleService from "../../modules/restaurant/service"
import { resizePhoto } from "./process-photo"

/**
 * Customer pages show photos from stable URLs the browser keeps (#278):
 * `/photos/<attachment id>/<file name>`. A replaced photo gets a new file,
 * so a URL never changes content and can be cached for a year. Only the
 * registered file of a registered photo is served; removed and pending
 * files answer 404, as they did behind signed URLs.
 */

/** The card width: a homepage card on a sharp screen. */
export const CARD_PHOTO_WIDTH = 640
/**
 * The thumbnail width: a dish photo is shown 96-144 CSS pixels wide, so 320
 * covers it on a sharp phone screen at a third of the card copy's bytes.
 */
export const THUMB_PHOTO_WIDTH = 320
/** The only widths served besides the full photo. */
export const PHOTO_WIDTHS = [THUMB_PHOTO_WIDTH, CARD_PHOTO_WIDTH] as const

type Attachment = { id: string; file_id: string }

const fileNameOf = (file_id: string) => file_id.split("/").pop() ?? file_id

/** The public URLs of a registered photo: full, card and thumbnail size. */
export function publicPhotoUrls(
  { id, file_id }: Attachment,
  backendUrl = process.env.MEDUSA_BACKEND_URL || "http://localhost:9000",
) {
  const url = `${backendUrl}/photos/${encodeURIComponent(id)}/${encodeURIComponent(fileNameOf(file_id))}`
  return {
    url,
    card_url: `${url}?w=${CARD_PHOTO_WIDTH}`,
    thumb_url: `${url}?w=${THUMB_PHOTO_WIDTH}`,
  }
}

/**
 * Recently served photos by file and width, at most 32 MB in all, the least
 * recently used dropped first. The staging Droplet has about 2 GB; the 29
 * demo covers at card size take 1-2 MB.
 */
const CACHE_BYTES = 32 * 1024 * 1024
const cache = new Map<string, Buffer>()
let cachedBytes = 0

function remember(key: string, bytes: Buffer) {
  if (bytes.length > CACHE_BYTES) return
  cache.set(key, bytes)
  cachedBytes += bytes.length
  for (const [oldest, value] of cache) {
    if (cachedBytes <= CACHE_BYTES) break
    cache.delete(oldest)
    cachedBytes -= value.length
  }
}

function recall(key: string) {
  const bytes = cache.get(key)
  if (bytes) {
    // Move to the end: most recently used.
    cache.delete(key)
    cache.set(key, bytes)
  }
  return bytes
}

/**
 * The WebP bytes of a registered photo at full size, or `width` wide; null
 * when the attachment does not exist or its file is not `fileName`.
 */
export async function readPublicPhoto(
  container: MedusaContainer,
  input: { attachment_id: string; file_name: string; width?: number },
): Promise<Buffer | null> {
  const [attachment] = await container
    .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
    .listPhotoAttachments(
      { id: input.attachment_id },
      { take: 1, select: ["id", "file_id"] },
    )
  if (!attachment || fileNameOf(attachment.file_id) !== input.file_name)
    return null
  const key = `${attachment.file_id}:${input.width ?? "full"}`
  const cached = recall(key)
  if (cached) return cached
  const stored =
    recall(`${attachment.file_id}:full`) ??
    (await container
      .resolve<IFileModuleService>(Modules.FILE)
      .getAsBuffer(attachment.file_id))
  if (!input.width) {
    remember(key, stored)
    return stored
  }
  const resized = await resizePhoto(stored, input.width)
  remember(key, resized)
  return resized
}
