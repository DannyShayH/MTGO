"use client"

import { useState, useTransition } from "react"
import { Button, Container, Heading, Text } from "@medusajs/ui"
import { OPENING_HOURS_TEXT, type Locale } from "@dtc/i18n"
import {
  saveOpeningHours,
  type Period,
  type Problem,
  type Week,
} from "@lib/data/opening-hours"

const display = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
const parse = (value: string) =>
  Number(value.slice(0, 2)) * 60 + Number(value.slice(3))

export function OpeningHoursEditor({
  initial,
  locale,
}: {
  initial: Week
  locale: Locale
}) {
  const text = OPENING_HOURS_TEXT[locale]
  const [week, setWeek] = useState(initial)
  const [problems, setProblems] = useState<Problem[]>([])
  const [message, setMessage] = useState("")
  const [pending, startTransition] = useTransition()
  const changeDay = (day: number, rows: Period[]) =>
    setWeek((previous) => ({
      ...previous,
      periods: [...previous.periods.filter((p) => p.weekday !== day), ...rows],
    }))
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <header>
        <Heading level="h1">{text.title}</Heading>
        <Text className="text-ui-fg-subtle mt-2">{text.intro}</Text>
      </header>
      <Container className="divide-y p-0">
        {text.weekdays.map((name, index) => {
          const day = index + 1
          const rows = week.periods.filter((p) => p.weekday === day)
          return (
            <section key={day} className="flex flex-col gap-3 p-4 sm:p-6">
              <Heading level="h2">{name}</Heading>
              {rows.length === 0 && (
                <Text className="text-ui-fg-subtle">{text.closed}</Text>
              )}
              {rows.map((row, period) => {
                const problem = problems.find(
                  (p) => p.weekday === day && p.period === period,
                )
                const id = `period-${day}-${period}`
                return (
                  <div key={id} className="flex flex-wrap items-end gap-3">
                    {(["opens_at", "closes_at"] as const).map((field) => (
                      <label key={field} className="flex flex-col gap-1">
                        {field === "opens_at" ? text.from : text.to}
                        <input
                          disabled={pending}
                          type="time"
                          step="900"
                          value={display(row[field])}
                          aria-invalid={!!problem}
                          aria-describedby={problem ? `${id}-error` : undefined}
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
                          className="border-ui-border-base bg-ui-bg-field rounded-md border p-2 text-base"
                        />
                      </label>
                    ))}
                    <Button
                      variant="secondary"
                      disabled={pending}
                      type="button"
                      onClick={() =>
                        changeDay(
                          day,
                          rows.filter((_, i) => i !== period),
                        )
                      }
                    >
                      {text.remove}
                    </Button>
                    {problem && (
                      <Text
                        id={`${id}-error`}
                        className="text-ui-fg-error w-full"
                      >
                        {text[problem.code]}
                      </Text>
                    )}
                  </div>
                )
              })}
              {rows.length < 2 && (
                <div>
                  <Button
                    variant="secondary"
                    disabled={pending}
                    type="button"
                    onClick={() =>
                      changeDay(day, [
                        ...rows,
                        { weekday: day, opens_at: 660, closes_at: 1320 },
                      ])
                    }
                  >
                    {text.add}
                  </Button>
                </div>
              )}
            </section>
          )
        })}
      </Container>
      <div>
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setMessage("")
              setProblems([])
              const result = await saveOpeningHours(week)
              if (result.week) {
                setWeek(result.week)
                setMessage(text.saved)
              } else {
                setProblems(result.problems ?? [])
                setMessage(result.stale ? text.stale : text.error)
              }
            })
          }
        >
          {text.save}
        </Button>
      </div>
      {message && <Text role="status">{message}</Text>}
    </div>
  )
}
