"use client"

import { useEffect, useRef, useState } from "react"

import {
  CARD_PHOTO_WIDTH,
  FULL_PHOTO_WIDTH,
  THUMB_PHOTO_WIDTH,
  type PhotoUrls,
} from "@lib/util/photo-urls"
import { clx } from "@modules/common/components/ui"

/**
 * How each place shows a photo (#278). A homepage card loads the 640-pixel
 * copy, at most ~60 KB; a dish thumbnail (96-144 CSS pixels) lets the browser
 * choose the 320- or 640-pixel copy; the menu banner chooses the card copy or
 * the full photo for the screen. `width`/`height` give
 * the shape before the photo arrives, so nothing moves when it does.
 */
type Kind = {
  width: number
  height: number
  className: string
  /** The `src`, `srcSet` and `sizes` for this place. */
  sources: (photo: PhotoUrls) => {
    src: string
    srcSet?: string
    sizes?: string
  }
  /** A dish photo shows the dish; a cover is decoration beside the name. */
  describes: boolean
  /** What shows without a photo: a quiet tile, or nothing. */
  hasPlaceholder: boolean
  testId?: string
}

const cardSize = (photo: PhotoUrls) => ({ src: photo.card_url })

const KINDS = {
  card: {
    width: CARD_PHOTO_WIDTH,
    height: 360,
    className: "aspect-[2/1] w-full object-cover xsmall:aspect-video",
    sources: cardSize,
    describes: false,
    hasPlaceholder: true,
  },
  banner: {
    width: FULL_PHOTO_WIDTH,
    height: 675,
    className: "h-full w-full object-cover",
    sources: (photo) => ({
      src: photo.url,
      srcSet: `${photo.card_url} ${CARD_PHOTO_WIDTH}w, ${photo.url} ${FULL_PHOTO_WIDTH}w`,
      sizes: "(min-width: 768px) 768px, 100vw",
    }),
    describes: false,
    hasPlaceholder: false,
  },
  dish: {
    width: CARD_PHOTO_WIDTH,
    height: 480,
    className:
      "aspect-[4/3] w-24 shrink-0 self-start rounded-card object-cover small:w-36",
    // `w-24` (96px), and `small:w-36` (144px) from 1024px wide.
    sources: (photo) =>
      photo.thumb_url
        ? {
            src: photo.thumb_url,
            srcSet: `${photo.thumb_url} ${THUMB_PHOTO_WIDTH}w, ${photo.card_url} ${CARD_PHOTO_WIDTH}w`,
            sizes: "(min-width: 1024px) 144px, 96px",
          }
        : { src: photo.card_url },
    describes: true,
    hasPlaceholder: false,
    testId: "menu-dish-photo",
  },
} satisfies Record<string, Kind>

/** A plate, for a Restaurant without a cover: quiet, and not its name again. */
function PlateIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-10 w-10 text-mtogo-text-secondary opacity-50"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M3 4v5a1.5 1.5 0 0 0 3 0V4M4.5 4v16M19.5 4c-1.4 0-2.5 2-2.5 5s1.1 4 2.5 4m0-9v16" />
    </svg>
  )
}

/**
 * A Restaurant photo that fades in over 200 ms once it has loaded, also with
 * reduced motion, since a fade does not move. Without a photo, or when it
 * fails to load, a cover shows a quiet tile and a dish shows nothing, so its
 * text takes the room instead of repeating its name in a box.
 */
export function PhotoWithPlaceholder({
  photo,
  name,
  missingText,
  kind,
  priority = false,
}: {
  photo: PhotoUrls | null | undefined
  name: string
  missingText: string
  kind: keyof typeof KINDS
  /**
   * Seen on the first screen: load at once and first. Every other photo loads
   * only as it nears the screen, so a page of covers costs only what is seen.
   */
  priority?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const image = useRef<HTMLImageElement>(null)
  // A photo can finish loading before React attaches onLoad.
  useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth) setLoaded(true)
  }, [])

  const shape: Kind = KINDS[kind]
  if (photo && !failed)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={image}
        {...shape.sources(photo)}
        width={shape.width}
        height={shape.height}
        alt={shape.describes ? name : ""}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={clx(
          shape.className,
          "transition-opacity duration-200 ease-out-strong",
          loaded ? "opacity-100" : "opacity-0",
        )}
        data-testid={shape.testId}
      />
    )
  if (!shape.hasPlaceholder) return null
  return (
    <div
      className="flex aspect-[2/1] w-full items-center justify-center bg-mtogo-surface-selected xsmall:aspect-video"
      data-testid="restaurant-cover-placeholder"
    >
      <span className="sr-only">{missingText}</span>
      <PlateIcon />
    </div>
  )
}
