import type { CuisineCode } from "@dtc/i18n"
import type { ReactNode } from "react"

/** The food itself: the peach discovery accent of the design brief. */
const BODY = "fill-mtogo-accent-peach-surface"
/** Crust, sauce, nori and seeds: the accent's own dark text tone. */
const DETAIL = "fill-mtogo-accent-peach-text"
/** Rice, plates and cups. */
const PALE = "fill-mtogo-surface-card"

/**
 * One duotone drawing per cuisine (#279) on a 24-pixel grid: peach food with
 * brown details and a 1.5 outline in the text colour, so the row reads as one
 * MTOGO set and the outline follows the chip's state (white when chosen).
 * Decorative: the chip's text names the cuisine.
 */
const DRAWINGS: Record<CuisineCode, ReactNode> = {
  pizza: (
    <>
      <path
        className={BODY}
        d="M3.8 7.6c5.2-3.1 11.2-3.1 16.4 0L12 21.2 3.8 7.6Z"
      />
      <path
        className={DETAIL}
        d="M3.8 7.6c5.2-3.1 11.2-3.1 16.4 0l-1.4 2.3c-4.4-2.5-9.2-2.5-13.6 0L3.8 7.6Z"
      />
      <circle className={DETAIL} cx="10" cy="12.6" r="1.3" />
      <circle className={DETAIL} cx="13.7" cy="15.2" r="1.1" />
      <circle className={DETAIL} cx="14.2" cy="11.4" r="0.8" stroke="none" />
    </>
  ),
  burger: (
    <>
      <path className={BODY} d="M4 10.8C4 6.9 7.6 4.5 12 4.5s8 2.4 8 6.3H4Z" />
      <rect
        className={DETAIL}
        x="3.5"
        y="12.4"
        width="17"
        height="3.2"
        rx="1.6"
      />
      <path
        className={BODY}
        d="M4.5 17.4h15a2 2 0 0 1-2 2.1h-11a2 2 0 0 1-2-2.1Z"
      />
      <circle className={DETAIL} stroke="none" cx="9" cy="7.7" r="0.6" />
      <circle className={DETAIL} stroke="none" cx="12" cy="6.9" r="0.6" />
      <circle className={DETAIL} stroke="none" cx="15" cy="7.7" r="0.6" />
    </>
  ),
  sushi: (
    <>
      <path
        className={DETAIL}
        d="M4.5 9v6c0 1.9 3.4 3.5 7.5 3.5s7.5-1.6 7.5-3.5V9"
      />
      <ellipse className={PALE} cx="12" cy="9" rx="7.5" ry="3.5" />
      <ellipse className={BODY} cx="12" cy="9" rx="3.2" ry="1.5" />
    </>
  ),
  asian: (
    <>
      <path d="m13.5 9 6.5-6M15.5 10l5.5-4.2" />
      <path
        className={DETAIL}
        d="M5.5 12c.8-2.2 3-2.8 4.4-1.6 1.2-1.6 3.4-1.6 4.4 0 1.3-1 3.4-.6 4.2 1.6H5.5Z"
      />
      <path className={BODY} d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z" />
      <path d="M9 20.5h6" />
    </>
  ),
  thai: (
    <>
      <path d="M15.2 6.3c-1.1-1.5-.6-3 .9-3.6" />
      <path
        className={BODY}
        d="M17.6 8.6c.6 5.1-3.6 11.6-11.1 12.6-1.4.2-1.6-1.3-.6-1.9 5.1-3.1 6.6-7.1 6.6-10.7 0-1.4 1.2-2.5 2.6-2.5s2.4 1.1 2.5 2.5Z"
      />
      <path
        className={DETAIL}
        d="M12.5 8.4c1-.9 4.2-.9 5.1.2-.3-1.4-1.3-2.4-2.6-2.4s-2.3 1-2.5 2.2Z"
      />
    </>
  ),
  indian: (
    <>
      <path d="M9 7.5c-.8-1 .8-2 0-3M12 7.5c-.8-1 .8-2 0-3M15 7.5c-.8-1 .8-2 0-3" />
      <path
        className={BODY}
        d="M3.5 11h17v1.5a6.5 6.5 0 0 1-6.5 6.5h-4a6.5 6.5 0 0 1-6.5-6.5V11Z"
      />
      <path d="M2.5 11h2M19.5 11h2" />
      <path className={DETAIL} d="M6 11c1.3-1.2 10.7-1.2 12 0H6Z" />
    </>
  ),
  italian: (
    <>
      <path d="M18 3v8.5M16.4 3v2.4c0 .7.7 1.2 1.6 1.2s1.6-.5 1.6-1.2V3" />
      <ellipse className={PALE} cx="12" cy="17" rx="9.5" ry="3.5" />
      <path
        className={BODY}
        d="M5 16.2c0-4 3.1-7 7-7s7 3 7 7c-4.5 1.1-9.5 1.1-14 0Z"
      />
      <path d="M7.5 14c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0M8.5 11.8c1.2-.9 2.3-.9 3.5 0s2.3.9 3.5 0" />
      <circle className={DETAIL} cx="10" cy="10" r="1.6" />
      <circle className={DETAIL} cx="13.6" cy="10.8" r="1.5" />
    </>
  ),
  middle_eastern: (
    <>
      <circle className={DETAIL} cx="8.3" cy="9.4" r="2.3" />
      <circle className={DETAIL} cx="15.7" cy="9.4" r="2.3" />
      <circle className={DETAIL} cx="12" cy="8.2" r="2.5" />
      <path className={BODY} d="M4.5 10.5h15a7.5 9 0 0 1-15 0Z" />
      <path d="M4.5 10.5c1.25-1 2.5-1 3.75 0s2.5 1 3.75 0 2.5-1 3.75 0 2.5 1 3.75 0" />
      <circle className={DETAIL} stroke="none" cx="9.5" cy="15.5" r="0.7" />
      <circle className={DETAIL} stroke="none" cx="14" cy="16.6" r="0.7" />
      <circle className={DETAIL} stroke="none" cx="12.4" cy="13.6" r="0.7" />
    </>
  ),
  mediterranean: (
    <>
      <path d="M12 9.5c0-2.3 1-4.3 3-5.5" />
      <path
        className={BODY}
        d="M15 4c2.4-1.1 5-.4 5.8 1.2-2 1.3-4.6 1.2-5.8-1.2Z"
      />
      <ellipse
        className={DETAIL}
        cx="8.8"
        cy="14.5"
        rx="4"
        ry="5"
        transform="rotate(-12 8.8 14.5)"
      />
      <ellipse
        className={BODY}
        cx="15.2"
        cy="14.8"
        rx="4"
        ry="5"
        transform="rotate(12 15.2 14.8)"
      />
      <path d="M14 12.2c.4-.6 1-.9 1.6-.9" />
    </>
  ),
  latin_american: (
    <>
      <circle className={DETAIL} cx="5.6" cy="10.6" r="1.7" />
      <circle className={DETAIL} cx="8.3" cy="7.9" r="1.7" />
      <circle className={DETAIL} cx="12" cy="6.9" r="1.7" />
      <circle className={DETAIL} cx="15.7" cy="7.9" r="1.7" />
      <circle className={DETAIL} cx="18.4" cy="10.6" r="1.7" />
      <path className={BODY} d="M3 18a9 9 0 0 1 18 0H3Z" />
      <path d="M7 18a5 5 0 0 1 10 0" />
    </>
  ),
  danish: (
    <>
      <path d="M12 10.4V6.2M12 8.6l-1.7-1.3M12 7.4l1.7-1.3M12 6.2l-1-1.4M12 6.2l1-1.4" />
      <path
        className={BODY}
        d="M4.6 14c.9-2.6 2.8-3.7 4.8-3 1.4-1.6 3.6-1.6 5 0 2-.6 3.9.4 4.9 3H4.6Z"
      />
      <path d="M8.3 13.3l.9-1.7M11.6 13.3l.6-2M14.9 13.3l.9-1.7" />
      <path d="M3.6 14.3c.8-.8 1.6-.8 2.4 0s1.6.8 2.4 0 1.6-.8 2.4 0 1.6.8 2.4 0 1.6-.8 2.4 0 1.6.8 2.4 0 1.6-.8 2.4 0" />
      <rect className={DETAIL} x="3" y="15" width="18" height="5" rx="1.5" />
      <circle className={PALE} stroke="none" cx="7" cy="17.6" r="0.6" />
      <circle className={PALE} stroke="none" cx="11" cy="18.2" r="0.6" />
      <circle className={PALE} stroke="none" cx="15.5" cy="17.4" r="0.6" />
    </>
  ),
  seafood: (
    <>
      <path
        className={BODY}
        d="M2.5 12c3-4.5 9-6 14-1.5l4-3v9l-4-3c-5 4.5-11 3-14-1.5Z"
      />
      <path d="M11 9c.6 1.9.6 4.1 0 6" />
      <circle className={DETAIL} stroke="none" cx="7" cy="11" r="1" />
    </>
  ),
  grill: (
    <>
      <path d="M9 6.3c-.8-1 .8-2 0-3M15 6.3c-.8-1 .8-2 0-3" />
      <path d="M8 15.4 6 21M16 15.4l2 5.6M12 16v5" />
      <path className={BODY} d="M3.5 9.5h17a8.5 6.5 0 0 1-17 0Z" />
      <path className={DETAIL} d="M5 9.5h14" />
    </>
  ),
  vegetarian: (
    <>
      <path d="M16.2 7.8 20.5 3.5M17.6 9.6c1.6-1 3.3-.9 4.4 0M14.4 6.4c1-1.6.9-3.3 0-4.4" />
      <path
        className={BODY}
        d="M16.4 7.6a3.7 3.7 0 0 0-5.2 0L3.4 19.7c-.3.5.2 1 .7.7l12.1-7.8a3.7 3.7 0 0 0 .2-5Z"
      />
      <path d="m8.4 14.6 1.4 1.4M10.9 11.6l1.6 1.6M13.4 9.2l1 1" />
    </>
  ),
  african: (
    <>
      <path className={BODY} d="M12 3.5 5 14h14L12 3.5Z" />
      <path d="M8.3 9h7.4" />
      <path
        className={DETAIL}
        d="M3 14h18v1.5a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V14Z"
      />
      <circle className={DETAIL} cx="12" cy="3.5" r="0.9" />
    </>
  ),
  cafe: (
    <>
      <path d="M8 6.5c-.8-1 .8-2 0-3M12 6.5c-.8-1 .8-2 0-3" />
      <path d="M16 11h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path
        className={BODY}
        d="M4 9.5h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-5Z"
      />
      <path className={DETAIL} d="M4 9.5h12v1.6H4z" />
    </>
  ),
}

export default function CuisineIcon({
  cuisine,
  className,
}: {
  cuisine: CuisineCode
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {DRAWINGS[cuisine]}
    </svg>
  )
}
