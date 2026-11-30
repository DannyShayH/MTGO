import sharp from "sharp"
import { MedusaError } from "@medusajs/framework/utils"

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const MAX_PHOTO_PIXELS = 20_000_000
export const MAX_PHOTO_OUTPUT_BYTES = 1024 * 1024
/** Stored photos fit this box: the menu banner's size (#278). */
export const STORED_PHOTO_SIZE = 1200
sharp.concurrency(2)

const invalid = (code: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, code, code)

/**
 * One limit for all image work, so uploads and resizes together never run
 * more than two sharp jobs on the small staging Droplet. An upload is
 * refused at once when both are busy; a resize waits its turn, up to a
 * bounded queue.
 */
const MAX_ACTIVE_PROCESSORS = 2
const MAX_WAITING_RESIZES = 32
let activeProcessors = 0
const waiting: (() => void)[] = []

function tryAcquire() {
  if (activeProcessors >= MAX_ACTIVE_PROCESSORS) return false
  activeProcessors += 1
  return true
}

function release() {
  // A waiting resize takes over the slot instead of freeing it.
  const next = waiting.shift()
  if (next) next()
  else activeProcessors -= 1
}

/** Accept only a canonical base64 body, then decode and publish a new WebP. */
export async function processPhoto(content: string): Promise<Buffer> {
  if (
    !content ||
    content.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 ||
    content.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(content)
  )
    throw invalid("photo_invalid")
  const input = Buffer.from(content, "base64")
  if (
    !input.length ||
    input.length > MAX_PHOTO_BYTES ||
    input.toString("base64") !== content
  )
    throw invalid("photo_invalid")
  if (!tryAcquire()) throw invalid("photo_rate_limit")
  try {
    const image = sharp(input, {
      limitInputPixels: MAX_PHOTO_PIXELS,
      animated: false,
      failOn: "error",
    }).timeout({ seconds: 10 })
    const metadata = await image.metadata()
    if (
      !["jpeg", "png", "webp"].includes(metadata.format ?? "") ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > MAX_PHOTO_PIXELS ||
      (metadata.pages ?? 1) !== 1
    )
      throw invalid("photo_invalid")
    const output = await image
      .rotate()
      .resize({
        width: STORED_PHOTO_SIZE,
        height: STORED_PHOTO_SIZE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 78, effort: 4 })
      .toBuffer()
    if (output.length > MAX_PHOTO_OUTPUT_BYTES) throw invalid("photo_invalid")
    return output
  } catch {
    throw invalid("photo_invalid")
  } finally {
    release()
  }
}

/**
 * A smaller copy of a stored photo, `width` pixels wide. Waits for a free
 * processor; refuses with `photo_busy` when the queue is full.
 */
export async function resizePhoto(stored: Buffer, width: number) {
  if (!tryAcquire()) {
    if (waiting.length >= MAX_WAITING_RESIZES)
      // Answered 503 by the error handler: try again shortly.
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "photo_busy",
        "photo_busy",
      )
    await new Promise<void>((resolve) => waiting.push(resolve))
  }
  try {
    return await sharp(stored, { failOn: "error" })
      .timeout({ seconds: 10 })
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72, effort: 4 })
      .toBuffer()
  } finally {
    release()
  }
}
