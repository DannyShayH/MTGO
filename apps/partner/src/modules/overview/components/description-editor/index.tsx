"use client"

import { startTransition, useActionState, useId, useState } from "react"
import {
  RESTAURANT_DESCRIPTION_MAX_LENGTH,
  RESTAURANT_DESCRIPTION_TEXT,
  formatText,
  type Locale,
  type Messages,
} from "@dtc/i18n"
import {
  Alert,
  Button,
  Container,
  Heading,
  Label,
  Textarea,
  clx,
} from "@medusajs/ui"
import {
  changeDescription,
  type RestaurantDescription,
} from "@lib/data/restaurant-description"

/** Characters as the backend counts them: after trimming, by code point. */
const lengthOf = (text: string) => [...text.trim()].length

/** One line, as the backend requires: a pasted line break becomes a space. */
const oneLine = (text: string) => text.replace(/[\r\n]+/g, " ")

function DescriptionField({
  label,
  lang,
  value,
  disabled,
  locale,
  onChange,
}: {
  label: string
  lang: Locale
  value: string
  disabled: boolean
  locale: Locale
  onChange: (value: string) => void
}) {
  const text = RESTAURANT_DESCRIPTION_TEXT[locale]
  const id = useId()
  const length = lengthOf(value)
  const isOver = length > RESTAURANT_DESCRIPTION_MAX_LENGTH
  return (
    <div className="flex min-w-0 flex-col gap-y-1.5">
      <Label htmlFor={id} size="small" weight="plus">
        {label}
      </Label>
      <Textarea
        id={id}
        lang={lang}
        rows={3}
        value={value}
        disabled={disabled}
        aria-invalid={isOver}
        aria-describedby={`${id}-count`}
        // The description is one paragraph, so Enter never adds a line.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault()
        }}
        onChange={(event) => onChange(oneLine(event.target.value))}
        className="min-h-[5.5rem] resize-y"
      />
      <p
        id={`${id}-count`}
        className={clx(
          "text-sm tabular-nums",
          isOver ? "text-ui-fg-error" : "text-ui-fg-subtle",
        )}
      >
        {isOver
          ? formatText(text.over, {
              count: length - RESTAURANT_DESCRIPTION_MAX_LENGTH,
            })
          : formatText(text.count, {
              count: length,
              max: RESTAURANT_DESCRIPTION_MAX_LENGTH,
            })}
      </p>
    </div>
  )
}

/**
 * Staff write the Danish and English sentence Customers read under the
 * Restaurant's name on the menu (#284). The count follows each keystroke and
 * saving is offered only for a change within 160 characters, the backend's
 * rule; a blank text clears that language.
 */
export function DescriptionEditor({
  initial,
  locale,
  messages,
}: {
  initial: RestaurantDescription
  locale: Locale
  messages: Messages
}) {
  const text = RESTAURANT_DESCRIPTION_TEXT[locale]
  const [state, dispatch, isPending] = useActionState(changeDescription, {})
  const stored = state.saved ?? initial
  const [da, setDa] = useState(initial.description_da ?? "")
  const [en, setEn] = useState(initial.description_en ?? "")
  const hasChanged =
    da.trim() !== (stored.description_da ?? "") ||
    en.trim() !== (stored.description_en ?? "")
  const isTooLong = [da, en].some(
    (value) => lengthOf(value) > RESTAURANT_DESCRIPTION_MAX_LENGTH,
  )
  const save = () =>
    startTransition(() =>
      dispatch({
        description_da: da.trim() || null,
        description_en: en.trim() || null,
      }),
    )
  return (
    <Container
      aria-labelledby="restaurant-description"
      role="region"
      className="rounded-card flex flex-col gap-y-4 px-4 py-4 sm:px-6"
    >
      <div className="flex flex-col gap-y-1">
        <Heading level="h2" id="restaurant-description">
          {text.heading}
        </Heading>
        <p className="text-ui-fg-subtle max-w-[60ch] text-pretty text-sm">
          {text.note}
        </p>
      </div>
      <div
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
        data-testid="description-editor"
      >
        <DescriptionField
          label={text.danish}
          lang="da"
          value={da}
          disabled={isPending}
          locale={locale}
          onChange={setDa}
        />
        <DescriptionField
          label={text.english}
          lang="en"
          value={en}
          disabled={isPending}
          locale={locale}
          onChange={setEn}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={save}
          disabled={!hasChanged || isTooLong}
          isLoading={isPending}
          className="min-h-11"
        >
          {isPending ? text.saving : text.save}
        </Button>
        <p
          role="status"
          aria-live="polite"
          className="text-ui-fg-subtle text-sm"
        >
          {state.saved && !hasChanged && !isPending ? text.saved : null}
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
