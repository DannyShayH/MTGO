"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import {
  Alert,
  Button,
  Container,
  Heading,
  IconButton,
  Text,
  clx,
  toast,
} from "@medusajs/ui"
import { ExclamationCircleSolid, PlusMini, XMark } from "@medusajs/icons"
import { OPENING_HOURS_TEXT, type Locale } from "@dtc/i18n"
import { saveOpeningHours, type Problem } from "@lib/data/opening-hours"
import type { Period, Week } from "@lib/opening-hours-save-body"

/** The partner app's press and focus treatment (design brief: scale 0.97, 2px focus ring). */
const PRESS =
  "ease-out-strong transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mtogo-focus-ring focus-visible:ring-offset-2 motion-safe:active:scale-[0.97]"

const display = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
const parse = (value: string) =>
  Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
/** The periods in weekday order, so a week edited day by day compares equal to the saved one. */
const fingerprint = (periods: Period[]) =>
  JSON.stringify(
    [1, 2, 3, 4, 5, 6, 7].flatMap((day) =>
      periods.filter((p) => p.weekday === day),
    ),
  )

export function OpeningHoursEditor({
  initial,
  locale,
}: {
  initial: Week
  locale: Locale
}) {
  const text = OPENING_HOURS_TEXT[locale]
  const [week, setWeek] = useState(initial)
  const [saved, setSaved] = useState(() => fingerprint(initial.periods))
  const [problems, setProblems] = useState<Problem[]>([])
  const [failure, setFailure] = useState<"stale" | "error" | null>(null)
  const [pending, startTransition] = useTransition()
  const isDirty = useMemo(
    () => fingerprint(week.periods) !== saved,
    [week.periods, saved],
  )

  // Leaving the page with unsaved hours asks first, as a closed tab loses them.
  useEffect(() => {
    if (!isDirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [isDirty])

  const changeDay = (day: number, rows: Period[]) => {
    setWeek((previous) => ({
      ...previous,
      periods: [...previous.periods.filter((p) => p.weekday !== day), ...rows],
    }))
    // A day's problems name its periods by position, which an edit may shift.
    setProblems((previous) => previous.filter((p) => p.weekday !== day))
  }

  const save = () =>
    startTransition(async () => {
      setFailure(null)
      setProblems([])
      const result = await saveOpeningHours(week)
      if (result.week) {
        setWeek(result.week)
        setSaved(fingerprint(result.week.periods))
        toast.success(text.saved)
      } else {
        setProblems(result.problems ?? [])
        setFailure(result.stale ? "stale" : "error")
      }
    })

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Heading level="h1">{text.title}</Heading>
        <Text className="text-ui-fg-subtle max-w-prose">{text.intro}</Text>
      </header>

      <Container className="divide-y p-0">
        {text.weekdays.map((name, index) => {
          const day = index + 1
          const rows = week.periods.filter((p) => p.weekday === day)
          const headingId = `weekday-${day}`
          return (
            <section
              key={day}
              aria-labelledby={headingId}
              className="grid gap-x-6 gap-y-1 px-4 py-3 sm:grid-cols-[8.5rem_1fr] sm:px-6"
            >
              <Heading
                level="h2"
                id={headingId}
                className={clx(
                  "txt-compact-medium-plus sm:flex sm:min-h-11 sm:items-center sm:self-start",
                  rows.length === 0 && "text-ui-fg-subtle",
                )}
              >
                {name}
              </Heading>

              <div
                className={clx(
                  "flex gap-2",
                  rows.length === 0
                    ? "flex-wrap items-center gap-x-4"
                    : "flex-col",
                )}
              >
                {rows.length === 0 && (
                  <Text className="text-ui-fg-muted">{text.closed}</Text>
                )}

                {rows.map((row, period) => {
                  const problem = problems.find(
                    (p) => p.weekday === day && p.period === period,
                  )
                  const id = `period-${day}-${period}`
                  const range = `${display(row.opens_at)}–${display(row.closes_at)}`
                  const isOvernight = row.closes_at < row.opens_at
                  return (
                    <div key={id} className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {(["opens_at", "closes_at"] as const).map((field) => (
                          <div key={field} className="contents">
                            {field === "closes_at" && (
                              <span
                                aria-hidden
                                className="text-ui-fg-muted px-0.5"
                              >
                                –
                              </span>
                            )}
                            <label
                              htmlFor={`${id}-${field}`}
                              className="sr-only"
                            >
                              {`${name}, ${field === "opens_at" ? text.from : text.to}`}
                            </label>
                            <input
                              id={`${id}-${field}`}
                              disabled={pending}
                              type="time"
                              step={900}
                              value={display(row[field])}
                              aria-invalid={!!problem}
                              aria-describedby={
                                problem ? `${id}-error` : undefined
                              }
                              onChange={(event) => {
                                if (!event.target.value) return
                                changeDay(
                                  day,
                                  rows.map((item, i) =>
                                    i === period
                                      ? {
                                          ...item,
                                          [field]: parse(event.target.value),
                                        }
                                      : item,
                                  ),
                                )
                              }}
                              className={clx(
                                "bg-ui-bg-field hover:bg-ui-bg-field-hover shadow-borders-base text-ui-fg-base transition-fg h-10 rounded-md px-3 text-base tabular-nums outline-none",
                                "focus-visible:shadow-borders-interactive-with-active disabled:text-ui-fg-disabled disabled:bg-ui-bg-disabled aria-[invalid=true]:shadow-borders-error",
                              )}
                            />
                          </div>
                        ))}
                        {isOvernight && (
                          <Text
                            size="small"
                            className="text-ui-fg-subtle whitespace-nowrap"
                          >
                            ({text.next_day})
                          </Text>
                        )}
                        <IconButton
                          variant="transparent"
                          type="button"
                          disabled={pending}
                          aria-label={`${text.remove} ${name} ${range}`}
                          title={text.remove}
                          onClick={() =>
                            changeDay(
                              day,
                              rows.filter((_, i) => i !== period),
                            )
                          }
                          className={clx(
                            "text-ui-fg-muted hover:text-ui-fg-base h-11 w-11",
                            PRESS,
                          )}
                        >
                          <XMark />
                        </IconButton>
                      </div>
                      {problem && (
                        <Text
                          id={`${id}-error`}
                          size="small"
                          className="text-ui-fg-error flex items-center gap-1.5"
                        >
                          <ExclamationCircleSolid
                            aria-hidden
                            className="shrink-0"
                          />
                          {text[problem.code]}
                        </Text>
                      )}
                    </div>
                  )
                })}

                {rows.length < 2 && (
                  <div>
                    <Button
                      variant="transparent"
                      disabled={pending}
                      type="button"
                      aria-label={`${text.add}, ${name}`}
                      onClick={() =>
                        changeDay(day, [
                          ...rows,
                          { weekday: day, opens_at: 660, closes_at: 1320 },
                        ])
                      }
                      className={clx(
                        "text-ui-fg-interactive hover:text-ui-fg-interactive-hover -ml-2 min-h-11 px-2",
                        PRESS,
                      )}
                    >
                      <PlusMini aria-hidden />
                      {text.add}
                    </Button>
                  </div>
                )}
              </div>
            </section>
          )
        })}
      </Container>

      {failure && (
        <Alert variant="error" role="alert">
          {failure === "stale" ? text.stale : text.error}
        </Alert>
      )}

      {/* The save stays in reach while staff scroll through the week. */}
      <div className="border-ui-border-base bg-ui-bg-subtle/95 sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t py-3 backdrop-blur">
        <Text size="small" role="status" className="text-ui-fg-subtle">
          {isDirty ? text.unsaved : text.unchanged}
        </Text>
        <Button
          isLoading={pending}
          disabled={!isDirty}
          onClick={save}
          className={clx("min-h-11 px-4", PRESS)}
        >
          {text.save}
        </Button>
      </div>
    </div>
  )
}
