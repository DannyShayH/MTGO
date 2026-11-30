/**
 * A Restaurant photo as the backend returns it to Customers (#278): stable
 * URLs the browser keeps for a year. `url` is the stored photo, at most 1200
 * pixels wide; `card_url` is a 640-pixel copy for cards; `thumb_url` is a
 * 320-pixel copy for dish thumbnails.
 */
export type PhotoUrls = { url: string; card_url: string; thumb_url?: string }

/** The thumbnail copy's width, for `srcset`. */
export const THUMB_PHOTO_WIDTH = 320
/** The card copy's width, for `srcset`. */
export const CARD_PHOTO_WIDTH = 640
/** The stored photo's largest width, for `srcset`. */
export const FULL_PHOTO_WIDTH = 1200
