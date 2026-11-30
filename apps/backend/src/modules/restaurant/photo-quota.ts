import { MedusaError } from "@medusajs/framework/utils"

/** A Restaurant may keep this many photos, of at most this many bytes in all. */
export const MAX_RESTAURANT_PHOTOS = 100
export const MAX_RESTAURANT_PHOTO_BYTES = 50 * 1024 * 1024
/** New photos a Restaurant may attach in one UTC day. */
export const MAX_DAILY_PHOTOS = 20

type Attachment = {
  id: string
  size_bytes: number
  request_id: string
  occurred_at: Date | string
}
type Change = {
  request_id: string
  action: string
  occurred_at: Date | string
}

const refuse = (code: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, code, code)

/**
 * Whether a Restaurant may attach one more photo now. The photo it replaces
 * (`current_id`) does not count. A demo seed (`is_seed`) skips only the daily
 * count, which guards against a staff account flooding storage; it is never
 * set from an API request. The totals per Restaurant always hold.
 */
export function checkPhotoQuota({
  attachments,
  changes,
  now,
  current_id,
  added_bytes = 0,
  is_seed = false,
}: {
  attachments: Attachment[]
  changes: Change[]
  now: Date
  current_id?: string
  added_bytes?: number
  is_seed?: boolean
}) {
  const others = attachments.filter(({ id }) => id !== current_id)
  const bytes = others.reduce((total, row) => total + row.size_bytes, 0)
  if (
    others.length >= MAX_RESTAURANT_PHOTOS ||
    bytes >= MAX_RESTAURANT_PHOTO_BYTES ||
    bytes + added_bytes > MAX_RESTAURANT_PHOTO_BYTES
  )
    throw refuse("photo_quota")
  if (is_seed) return
  const today = now.toISOString().slice(0, 10)
  const isToday = (date: Date | string) =>
    new Date(date).toISOString().startsWith(today)
  const recorded = new Set(changes.map(({ request_id }) => request_id))
  // Attachments from before the change history count by their own time.
  const legacy = attachments.filter(
    ({ request_id, occurred_at }) =>
      !recorded.has(request_id) && isToday(occurred_at),
  ).length
  const attached = changes.filter(
    ({ action, occurred_at }) => action === "attach" && isToday(occurred_at),
  ).length
  if (legacy + attached >= MAX_DAILY_PHOTOS) throw refuse("photo_rate_limit")
}
