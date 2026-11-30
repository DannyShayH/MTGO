import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { readPublicPhoto } from "../../../../workflows/photos/public-photo"
import type { GetPhotoQuery } from "../../validators"

/**
 * GET /photos/{attachment id}/{file name}[?w=640|320]: a registered
 * Restaurant photo for Customer pages (#278), at full, card or thumbnail size. No key is
 * needed: an <img> sends none. The URL names one file, and a replaced photo
 * gets a new file, so the browser may keep the answer for a year.
 */
export async function GET(
  req: MedusaRequest<unknown, GetPhotoQuery>,
  res: MedusaResponse,
) {
  const { w } = req.validatedQuery as GetPhotoQuery
  const bytes = await readPublicPhoto(req.scope, {
    attachment_id: req.params.id,
    file_name: req.params.file,
    width: w ? Number(w) : undefined,
  })
  if (!bytes)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "photo_not_found",
      "photo_not_found",
    )
  res.setHeader("Content-Type", "image/webp")
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable")
  res.setHeader("X-Content-Type-Options", "nosniff")
  // The storefront and the backend are different sites.
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin")
  // Lets the storefront's pages time the photo (size, cache hit, LCP).
  res.setHeader("Timing-Allow-Origin", "*")
  res.status(200).send(bytes)
}
