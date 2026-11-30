"use client"

import {
  CUISINE_NAMES,
  CUISINE_TEXT,
  type CuisineCode,
  type Locale,
} from "@dtc/i18n"
import { ChevronLeftMini, ChevronRightMini } from "@medusajs/icons"
import { useEffect, useRef, useState } from "react"

import { clx, focusRing } from "@modules/common/components/ui"
import CuisineIcon from "@modules/restaurants/components/cuisine-icon"

/** A pixel of slack, so a sub-pixel scroll position still counts as the end. */
const EDGE = 2

/** With a mouse the row stays inside the page, between its arrows. */
const FINE_POINTER_LAYOUT =
  "[@media(hover:hover)_and_(pointer:fine)]:mx-0 [@media(hover:hover)_and_(pointer:fine)]:gap-2"
const FINE_POINTER_ROW =
  "[@media(hover:hover)_and_(pointer:fine)]:scroll-px-1 [@media(hover:hover)_and_(pointer:fine)]:px-1"

/**
 * The homepage's cuisine row (#279): one toggle per cuisine, a food drawing
 * on a tile above its name. A chosen chip gets a tinted tile and a teal ring. The row scrolls sideways on its own and the page
 * never scrolls with it. A fade marks each side that has more chips; with a
 * mouse, an arrow beside the row on that side pages it. Touch swipes instead, and the
 * keyboard tabs through the chips, which scroll into view, so the arrows are
 * left out of the tab order and the accessibility tree.
 */
export default function CuisineChips({
  locale,
  cuisines,
  chosen,
  onChoose,
}: {
  locale: Locale
  cuisines: CuisineCode[]
  chosen?: CuisineCode
  /** The cuisine pressed; the chosen one again clears the choice. */
  onChoose: (cuisine: CuisineCode | undefined) => void
}) {
  const names = CUISINE_NAMES[locale]
  const rowRef = useRef<HTMLDivElement>(null)
  const [hasMoreBefore, setHasMoreBefore] = useState(false)
  const [hasMoreAfter, setHasMoreAfter] = useState(false)

  // Which sides hide chips, kept current while scrolling and resizing.
  useEffect(() => {
    const row = rowRef.current
    if (!row) return
    const measure = () => {
      setHasMoreBefore(row.scrollLeft > EDGE)
      setHasMoreAfter(row.scrollLeft + row.clientWidth < row.scrollWidth - EDGE)
    }
    measure()
    row.addEventListener("scroll", measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => {
      row.removeEventListener("scroll", measure)
      observer.disconnect()
    }
  }, [cuisines.length])

  const page = (direction: -1 | 1) => {
    const row = rowRef.current
    if (!row) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    row.scrollBy({
      left: direction * row.clientWidth * 0.8,
      behavior: reduce ? "auto" : "smooth",
    })
  }

  return (
    // Touch: the row bleeds to the screen's edges. Mouse: the arrows take
    // their own columns beside it, so they never cover a chip.
    <div className={clx("-mx-6 flex items-start", FINE_POINTER_LAYOUT)}>
      <PageArrow
        side="before"
        isShown={hasMoreBefore}
        onPage={() => page(-1)}
      />
      <div className="relative min-w-0 flex-1">
        <div
          ref={rowRef}
          role="group"
          aria-label={CUISINE_TEXT[locale].filter_label}
          className={clx(
            "flex snap-x snap-proximity scroll-px-6 gap-1 overflow-x-auto overscroll-x-contain px-6 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            FINE_POINTER_ROW,
          )}
          data-testid="cuisine-chips"
        >
          {cuisines.map((cuisine) => {
            const isPressed = cuisine === chosen
            return (
              <button
                key={cuisine}
                type="button"
                aria-pressed={isPressed}
                onClick={() => onChoose(isPressed ? undefined : cuisine)}
                className={clx(
                  "group/chip flex min-w-[5.25rem] shrink-0 snap-start flex-col items-center gap-2 rounded-xl px-2 pb-1.5 pt-1 transition-transform duration-150 ease-out-strong motion-safe:active:scale-[0.97]",
                  focusRing,
                  "focus-visible:ring-offset-mtogo-surface-page",
                )}
                data-testid="cuisine-chip"
                data-cuisine={cuisine}
              >
                <span
                  className={clx(
                    "grid size-16 place-items-center rounded-2xl text-mtogo-text-primary transition-[background-color,box-shadow] duration-150 ease-out-strong",
                    isPressed
                      ? // The drawing keeps its own colours when chosen; the tile and ring say so.
                        "bg-mtogo-surface-selected shadow-md ring-2 ring-mtogo-action-primary"
                      : "bg-mtogo-surface-card shadow-sm ring-1 ring-mtogo-border-subtle [@media(hover:hover)]:group-hover/chip:shadow-md",
                  )}
                >
                  {/* A small lift on hover, so the food leans toward the pointer. */}
                  <CuisineIcon
                    cuisine={cuisine}
                    className="size-10 transition-transform duration-200 ease-out-strong motion-safe:[@media(hover:hover)]:group-hover/chip:-translate-y-0.5 motion-safe:[@media(hover:hover)]:group-hover/chip:scale-105"
                  />
                </span>
                <span
                  className={clx(
                    // One weight in both states, so choosing never shifts the row.
                    "whitespace-nowrap text-sm font-medium leading-5",
                    isPressed
                      ? "text-mtogo-text-link"
                      : "text-mtogo-text-primary",
                  )}
                >
                  {names[cuisine]}
                </span>
              </button>
            )
          })}
        </div>
        <Fade side="before" isShown={hasMoreBefore} />
        <Fade side="after" isShown={hasMoreAfter} />
      </div>
      <PageArrow side="after" isShown={hasMoreAfter} onPage={() => page(1)} />
    </div>
  )
}

/** A side that hides chips fades into the page. */
function Fade({
  side,
  isShown,
}: {
  side: "before" | "after"
  isShown: boolean
}) {
  return (
    <div
      aria-hidden="true"
      className={clx(
        "pointer-events-none absolute inset-y-0 w-10 transition-opacity duration-150 ease-out-strong",
        side === "before"
          ? "left-0 bg-gradient-to-r from-mtogo-surface-page to-transparent"
          : "right-0 bg-gradient-to-l from-mtogo-surface-page to-transparent",
        isShown ? "opacity-100" : "opacity-0",
      )}
      data-testid={`cuisine-fade-${side}`}
    />
  )
}

/**
 * With a mouse, the arrow beside the row on a side that hides chips. It keeps
 * its column when hidden, so the row never shifts as it scrolls.
 */
function PageArrow({
  side,
  isShown,
  onPage,
}: {
  side: "before" | "after"
  isShown: boolean
  onPage: () => void
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onClick={onPage}
      className={clx(
        // Centred on the 64px tiles: 10px above them, then half a tile less half the arrow.
        "mt-[1.375rem] hidden size-10 shrink-0 place-items-center rounded-full bg-mtogo-surface-card text-mtogo-text-primary shadow-md ring-1 ring-mtogo-border-subtle transition-[opacity,transform,background-color] duration-150 ease-out-strong hover:bg-mtogo-surface-selected motion-safe:active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:grid",
        isShown ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      data-testid={`cuisine-scroll-${side}`}
    >
      {side === "before" ? <ChevronLeftMini /> : <ChevronRightMini />}
    </button>
  )
}
