"use client"

import { useId, useState } from "react"
import {
  formatOperationsAverage,
  formatOperationsWeekday,
  formatText,
  operationsBusyWeeks,
  RESTAURANT_OPERATIONS_TEXT,
  type Locale,
} from "@dtc/i18n"
import { Select } from "@medusajs/ui"
import { HourHeatmap, LegendKey, TimeBars, formatCount } from "@dtc/charts"
import type { BusyHours } from "@lib/data/operations"
import { ChartNumbers } from "./chart-numbers"

const HOUR_COLUMNS = Array.from({ length: 24 }, (_, hour) =>
  String(hour).padStart(2, "0"),
)

/**
 * Busy hours' picture and numbers (#269). From `lg`, the 7 × 24 heatmap
 * with every average in its cell and the busiest outlined; below it, one
 * weekday at a time as bars by hour, today's weekday first, so nothing
 * scrolls sideways on a phone. Under either, one table holds all 168
 * averages, the hours as rows and the weekdays as its seven columns, which
 * fits a 390 px phone and is always there for screen readers.
 */
export function BusyHoursBody({
  busy,
  today,
  locale,
}: Readonly<{ busy: BusyHours; today: number; locale: Locale }>) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const [shownWeekday, setShownWeekday] = useState(today)
  const labelId = useId()
  const formatAverage = (value: number) =>
    formatOperationsAverage(value, locale)
  const shownDay =
    busy.days.find(({ weekday }) => weekday === shownWeekday) ?? busy.days[0]
  return (
    <>
      <HourHeatmap
        className="hidden px-4 py-4 sm:px-6 lg:block"
        columns={HOUR_COLUMNS}
        rows={busy.days.map(({ weekday, hours }) => ({
          key: String(weekday),
          label: formatOperationsWeekday(weekday, locale),
          cells: hours.map(({ local_time, average }) => ({
            key: local_time,
            value: average,
            text: formatAverage(average),
          })),
        }))}
        highlight={
          busy.busiest && {
            row: String(busy.busiest.weekday),
            cell: busy.busiest.local_time,
          }
        }
      />
      <div className="flex flex-col gap-y-3 px-4 py-4 sm:px-6 lg:hidden">
        <div className="flex items-center gap-x-2">
          <span id={labelId} className="sr-only">
            {text.weekday}
          </span>
          <Select
            value={String(shownWeekday)}
            onValueChange={(next) => setShownWeekday(Number(next))}
          >
            <Select.Trigger aria-labelledby={labelId} className="min-h-11 w-44">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {busy.days.map(({ weekday }) => (
                <Select.Item key={weekday} value={String(weekday)}>
                  {formatOperationsWeekday(weekday, locale, "long")}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>
        <TimeBars
          height={200}
          tickSpacing={36}
          narrowCounts="none"
          locale={locale}
          bars={shownDay.hours.map(({ local_time, average }) => ({
            key: local_time,
            tick: local_time.slice(0, 2),
            notes: [],
            count: average,
          }))}
          legend={<LegendKey mark="bar">{text.busy_key}</LegendKey>}
        />
      </div>
      <ChartNumbers
        caption={formatText(text.busy_hours_caption, {
          weeks: operationsBusyWeeks(busy.weeks, locale),
          total: formatCount(busy.total, locale),
        })}
        categoryHeader={text.hour}
        valueHeader={busy.days.map(({ weekday }) =>
          formatOperationsWeekday(weekday, locale),
        )}
        rows={HOUR_COLUMNS.map((_, hour) => ({
          key: busy.days[0].hours[hour].local_time,
          label: busy.days[0].hours[hour].local_time,
          values: busy.days.map(({ hours }) =>
            formatAverage(hours[hour].average),
          ),
        }))}
        showLabel={text.show_numbers}
        hideLabel={text.hide_numbers}
        locale={locale}
      />
    </>
  )
}
