import { z } from "@medusajs/framework/zod"
import {
  CARD_PHOTO_WIDTH,
  THUMB_PHOTO_WIDTH,
} from "../../workflows/photos/public-photo"

/**
 * Only the full size, the card size or the thumbnail size: any other width
 * is refused before any image work, so nobody can make the server resize in
 * a loop.
 */
export const GetPhotoSchema = z.object({
  w: z
    .enum([String(THUMB_PHOTO_WIDTH), String(CARD_PHOTO_WIDTH)] as [
      string,
      string,
    ])
    .optional(),
})
export type GetPhotoQuery = z.infer<typeof GetPhotoSchema>
