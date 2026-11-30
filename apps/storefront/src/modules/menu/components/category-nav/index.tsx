"use client"

import { useEffect, useRef, useState } from "react"

import { clx, focusRing } from "@modules/common/components/ui"

/** The sticky header's height (`h-16`) plus a little air. */
const HEADER = 64
/** The row itself, below the header; sections scroll to just under it. */
const ROW = 60

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * The menu's categories as one row that scrolls sideways and sticks under
 * the header (#278). The chip of the section in view is marked, and kept in
 * view in the row; a chip scrolls to its section smoothly, or at once with
 * reduced motion. Without JavaScript the chips are plain anchor links.
 */
export default function CategoryNav({
  label,
  categories,
}: {
  label: string
  categories: { id: string; name: string }[]
}) {
  const [active, setActive] = useState(categories[0]?.id)
  const row = useRef<HTMLUListElement>(null)

  // The section in view is the last one whose heading has passed a line a
  // third of the way down the space below the row, so a section is marked
  // once it fills the screen, not only when its heading reaches the row. At
  // the bottom of the page the last section is marked, since a short last
  // section never reaches that line.
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const line = HEADER + ROW + (window.innerHeight - HEADER - ROW) / 3
      let current = categories[0]?.id
      for (const { id } of categories) {
        const section = document.getElementById(id)
        if (section && section.getBoundingClientRect().top <= line) current = id
      }
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2
      if (atBottom && window.scrollY > 0)
        current = categories[categories.length - 1]?.id
      setActive(current)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [categories])

  // Keep the marked chip in view within the row, without moving the page.
  useEffect(() => {
    const list = row.current
    const chip = list?.querySelector<HTMLElement>(`[data-category="${active}"]`)
    if (!list || !chip) return
    const left = chip.offsetLeft - (list.clientWidth - chip.offsetWidth) / 2
    list.scrollTo({
      left,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
  }, [active])

  const go = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const section = document.getElementById(id)
    if (!section) return
    event.preventDefault()
    window.scrollTo({
      top: section.getBoundingClientRect().top + window.scrollY - HEADER - ROW,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    })
    history.replaceState(null, "", `#${id}`)
    setActive(id)
    // Keyboard and screen reader users continue from the chosen section.
    document.getElementById(`${id}-title`)?.focus({ preventScroll: true })
  }

  return (
    <nav
      aria-label={label}
      className="sticky top-16 z-40 -mx-6 border-b border-mtogo-border-subtle bg-mtogo-surface-page/85 backdrop-blur-md xsmall:mx-0 xsmall:rounded-b-card [@media(prefers-reduced-transparency:reduce)]:bg-mtogo-surface-page [@media(prefers-reduced-transparency:reduce)]:backdrop-filter-none"
      data-testid="menu-category-nav"
    >
      <ul
        ref={row}
        className="flex gap-2 overflow-x-auto px-6 py-2 [scrollbar-width:none] xsmall:px-1 [&::-webkit-scrollbar]:hidden"
      >
        {categories.map(({ id, name }) => {
          const current = id === active
          return (
            <li key={id} className="shrink-0" data-category={id}>
              <a
                href={`#${id}`}
                onClick={(event) => go(event, id)}
                aria-current={current ? "true" : undefined}
                className={clx(
                  "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-base font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out-strong motion-reduce:transition-none motion-safe:active:scale-[0.97]",
                  current
                    ? "border-mtogo-action-primary bg-mtogo-surface-selected text-mtogo-text-link"
                    : "border-mtogo-border-control bg-mtogo-surface-card text-mtogo-text-primary [@media(hover:hover)]:hover:bg-mtogo-surface-selected",
                  focusRing,
                )}
              >
                {name}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
