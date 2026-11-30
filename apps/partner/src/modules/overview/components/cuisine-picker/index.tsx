"use client"

import { startTransition, useActionState, useState } from "react"
import {
  CUISINE_CODES,
  CUISINE_NAMES,
  CUISINE_TEXT,
  orderCuisines,
  type CuisineCode,
  type Locale,
  type Messages,
} from "@dtc/i18n"
import { CheckMini } from "@medusajs/icons"
import { Alert, Button, Container, Heading, clx } from "@medusajs/ui"
import { changeCuisines } from "@lib/data/restaurant-cuisines"

/**
 * Staff choose their Restaurant's cuisines from the fixed list (#279): one
 * toggle per cuisine, then one save. The choice shows on the Customer
 * homepage on its next visit. Saving is offered only when the choice differs
 * from what is stored.
 */
export function CuisinePicker({
  initial,
  locale,
  messages,
}: {
  initial: string[]
  locale: Locale
  messages: Messages
}) {
  const text = CUISINE_TEXT[locale]
  const names = CUISINE_NAMES[locale]
  const [state, dispatch, isPending] = useActionState(changeCuisines, {})
  const stored = state.saved ?? orderCuisines(initial)
  const [chosen, setChosen] = useState<CuisineCode[]>(orderCuisines(initial))
  const hasChanged = chosen.join() !== stored.join()
  const toggle = (code: CuisineCode) =>
    setChosen((current) =>
      orderCuisines(
        current.includes(code)
          ? current.filter((item) => item !== code)
          : [...current, code],
      ),
    )
  const save = () => startTransition(() => dispatch(chosen))
  return (
    <Container
      aria-labelledby="restaurant-cuisines"
      role="region"
      className="rounded-card flex flex-col gap-y-4 px-4 py-4 sm:px-6"
    >
      <div className="flex flex-col gap-y-1">
        <Heading level="h2" id="restaurant-cuisines">
          {text.partner_heading}
        </Heading>
        <p className="text-ui-fg-subtle text-sm">{text.partner_note}</p>
      </div>
      <ul className="flex flex-wrap gap-2" data-testid="cuisine-picker">
        {CUISINE_CODES.map((code) => {
          const isChosen = chosen.includes(code)
          return (
            <li key={code}>
              <button
                type="button"
                aria-pressed={isChosen}
                disabled={isPending}
                onClick={() => toggle(code)}
                className={clx(
                  "focus-visible:ring-mtogo-focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium motion-safe:transition-[background-color,border-color,transform] motion-safe:duration-150 motion-safe:active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60",
                  isChosen
                    ? "border-ui-border-interactive bg-ui-bg-highlight text-ui-fg-interactive"
                    : "border-ui-border-base bg-ui-bg-base text-ui-fg-base hover:bg-ui-bg-base-hover",
                )}
              >
                {/* The check says "chosen" without relying on the colour. */}
                {isChosen && <CheckMini aria-hidden="true" />}
                {names[code]}
              </button>
            </li>
          )
        })}
      </ul>
      {chosen.length === 0 && (
        <p className="text-ui-fg-subtle text-sm">{text.partner_none_chosen}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={save}
          disabled={!hasChanged}
          isLoading={isPending}
          className="min-h-11"
        >
          {isPending ? text.partner_saving : text.partner_save}
        </Button>
        <p
          role="status"
          aria-live="polite"
          className="text-ui-fg-subtle text-sm"
        >
          {state.saved && !hasChanged && !isPending ? text.partner_saved : null}
        </p>
      </div>
      {state.error && (
        <Alert variant="error" role="alert">
          {messages.codes[state.error]}
        </Alert>
      )}
    </Container>
  )
}
