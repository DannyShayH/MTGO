"use client"

import { CUSTOMER_HOME_TEXT, formatText, type Locale } from "@dtc/i18n"
import { MagnifyingGlass, MapPin, XMarkMini } from "@medusajs/icons"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useId, useRef, useState } from "react"

import { searchLocations } from "@lib/data/restaurants"
import { choiceQuery, type LocationChoice } from "@lib/util/location-choices"
import { clx, focusRing } from "@modules/common/components/ui"
import { describeChoice } from "@modules/restaurants/components/location-choices"

const DEBOUNCE_MS = 250

type Lookup =
  | { state: "idle" }
  | { state: "searching" }
  | { state: "found"; q: string; choices: LocationChoice[] }
  | { state: "failed" }

/**
 * The homepage's location field: a combobox over the Danish register. It is
 * a plain search form first, so the server renders the choices without
 * JavaScript; with it, choices appear while typing and a selection navigates
 * to the filtered list. Selecting never changes an address or a basket.
 */
export default function LocationSearch({
  countryCode,
  locale,
  initialQuery = "",
  tone = "primary",
  autoFocus = false,
}: {
  countryCode: string
  locale: Locale
  initialQuery?: string
  /** The surface the field sits on: the teal band or a card. */
  tone?: "primary" | "card"
  autoFocus?: boolean
}) {
  const onPrimary = tone === "primary"
  const text = CUSTOMER_HOME_TEXT[locale]
  const router = useRouter()
  // A chosen cuisine (#279) stays chosen in the new location, however it is picked.
  const cuisine = useSearchParams().get("cuisine")
  const listId = useId()
  const [value, setValue] = useState(initialQuery)
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" })
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const requestNumber = useRef(0)
  const blurTimer = useRef<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(
    () => () => {
      if (blurTimer.current) window.clearTimeout(blurTimer.current)
    },
    [],
  )

  // Looks the typed text up after a short pause; a later keystroke cancels an earlier lookup.
  useEffect(() => {
    const q = value.trim()
    if (!q) return
    const request = ++requestNumber.current
    const timer = window.setTimeout(async () => {
      setLookup({ state: "searching" })
      const result = await searchLocations(q)
      if (request !== requestNumber.current) return
      setLookup(
        result.state === "found"
          ? { state: "found", q, choices: result.choices }
          : { state: "failed" },
      )
      setActive(-1)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [value])

  const choices = lookup.state === "found" ? lookup.choices : []
  const showList = open && lookup.state === "found" && choices.length > 0

  // The selected location is shown above the list, so the field is free for the next search.
  const select = (choice: LocationChoice) => {
    setOpen(false)
    requestNumber.current += 1
    setValue("")
    setLookup({ state: "idle" })
    const keepCuisine = cuisine ? `&cuisine=${encodeURIComponent(cuisine)}` : ""
    router.push(`/${countryCode}${choiceQuery(choice)}${keepCuisine}`)
  }

  // Clearing keeps the focus in the field, ready for the next place.
  const clear = () => {
    requestNumber.current += 1
    setValue("")
    setLookup({ state: "idle" })
    inputRef.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && choices.length) {
      event.preventDefault()
      setOpen(true)
      setActive((index) => (index + 1) % choices.length)
    } else if (event.key === "ArrowUp" && choices.length) {
      event.preventDefault()
      setOpen(true)
      setActive((index) => (index <= 0 ? choices.length - 1 : index - 1))
    } else if (event.key === "Enter" && showList && active >= 0) {
      event.preventDefault()
      select(choices[active])
    } else if (event.key === "Escape" && open) {
      event.preventDefault()
      setOpen(false)
    }
  }

  const status =
    lookup.state === "searching"
      ? text.searching
      : lookup.state === "found" && value.trim() && choices.length === 0
        ? formatText(text.no_matches, { q: lookup.q })
        : null

  return (
    <form
      action={`/${countryCode}`}
      method="get"
      role="search"
      className="flex flex-col gap-2 xsmall:gap-3"
      onSubmit={() => setOpen(false)}
    >
      {cuisine && <input type="hidden" name="cuisine" value={cuisine} />}
      <label
        htmlFor="location-search"
        className={clx(
          "text-balance font-medium",
          onPrimary
            ? "text-base leading-6 xsmall:text-lg xsmall:leading-7"
            : "text-base leading-6",
        )}
      >
        {text.search_label}
      </label>
      <div className="relative">
        {/* One field: where, what you typed, and go. The ring follows the
            input's keyboard focus; the buttons inside keep their own. */}
        <div
          className={clx(
            "flex items-center gap-1 rounded-2xl bg-mtogo-surface-card p-1.5 text-mtogo-text-primary has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-mtogo-focus-ring has-[input:focus-visible]:ring-offset-2",
            onPrimary
              ? "shadow-lg has-[input:focus-visible]:ring-offset-mtogo-action-primary"
              : "border border-mtogo-border-control",
          )}
        >
          <MapPin
            aria-hidden="true"
            className="ml-2 shrink-0 text-mtogo-action-primary"
          />
          <input
            ref={inputRef}
            id="location-search"
            name="q"
            type="search"
            role="combobox"
            autoComplete="off"
            enterKeyHint="search"
            // Only set when the Customer has just asked to change location.
            autoFocus={autoFocus}
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls={listId}
            aria-activedescendant={
              showList && active >= 0 ? `${listId}-${active}` : undefined
            }
            aria-describedby="location-search-hint"
            placeholder={text.search_placeholder}
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setOpen(true)
              if (!event.target.value.trim()) {
                requestNumber.current += 1
                setLookup({ state: "idle" })
              }
            }}
            onFocus={() => {
              if (blurTimer.current) window.clearTimeout(blurTimer.current)
              blurTimer.current = null
              setOpen(true)
            }}
            onBlur={() => {
              blurTimer.current = window.setTimeout(() => {
                setOpen(false)
                blurTimer.current = null
              }, 120)
            }}
            onKeyDown={onKeyDown}
            className="h-11 min-w-0 flex-1 truncate bg-transparent px-1.5 text-base text-mtogo-text-primary placeholder:text-mtogo-text-secondary focus:outline-none [&::-webkit-search-cancel-button]:appearance-none"
            data-testid="location-search-input"
          />
          {value && (
            <button
              type="button"
              onClick={clear}
              aria-label={text.search_clear}
              className={clx(
                "grid size-11 shrink-0 place-items-center rounded-full text-mtogo-text-secondary transition-[background-color,transform] duration-150 ease-out-strong hover:bg-mtogo-surface-selected hover:text-mtogo-text-primary motion-safe:active:scale-[0.97]",
                focusRing,
              )}
              data-testid="location-search-clear"
            >
              <XMarkMini aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            className={clx(
              "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-mtogo-action-primary px-3 text-base font-medium text-mtogo-text-on-primary transition-[background-color,transform] duration-150 ease-out-strong hover:bg-mtogo-action-primary-hover active:bg-mtogo-action-primary-pressed motion-safe:active:scale-[0.97] xsmall:px-5",
              focusRing,
            )}
          >
            {/* On a phone the button is the magnifier; its name stays the same. */}
            <MagnifyingGlass aria-hidden="true" className="xsmall:hidden" />
            <span className="sr-only xsmall:not-sr-only">
              {text.search_button}
            </span>
          </button>
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label={text.suggestions_label}
          hidden={!showList}
          className="absolute inset-x-0 top-[calc(100%+0.5rem)] z-20 max-h-80 overflow-y-auto rounded-2xl border border-mtogo-border-subtle bg-mtogo-surface-card p-1.5 text-mtogo-text-primary shadow-lg"
          data-testid="location-suggestions"
        >
          {choices.map((choice, index) => {
            const { primary, secondary } = describeChoice(choice, text)
            return (
              <li
                key={primary}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(choice)}
                onMouseEnter={() => setActive(index)}
                className={clx(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2",
                  index === active && "bg-mtogo-surface-selected",
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid size-9 shrink-0 place-items-center rounded-full bg-mtogo-surface-selected text-mtogo-action-primary"
                >
                  <MapPin />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-base font-medium leading-6">
                    {primary}
                  </span>
                  {secondary && (
                    <span className="truncate text-sm leading-5 text-mtogo-text-secondary">
                      {secondary}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      {/* On a phone the hint is read with the field but not shown, so the
          first Restaurants fit on the first screen (#278). */}
      <p
        id="location-search-hint"
        className={clx(
          "sr-only text-sm leading-5 xsmall:not-sr-only",
          onPrimary ? "opacity-90" : "text-mtogo-text-secondary",
        )}
      >
        {text.search_hint}
      </p>
      <div
        role="status"
        aria-live="polite"
        className="text-base leading-6 empty:hidden xsmall:min-h-6 xsmall:empty:block"
      >
        {status && <span data-testid="location-search-status">{status}</span>}
        {lookup.state === "failed" && (
          <span
            className="inline-block rounded-md bg-mtogo-status-error-surface px-3 py-1 text-mtogo-status-error-text"
            data-testid="location-search-failed"
          >
            {text.lookup_failed}
          </span>
        )}
      </div>
    </form>
  )
}
