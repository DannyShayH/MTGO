"use client"

import { useId, useTransition } from "react"
import { useRouter } from "next/navigation"
import { RESTAURANT_OPERATIONS_TEXT, type Locale } from "@dtc/i18n"
import { Select } from "@medusajs/ui"
import {
  OPERATIONS_RANGES,
  operationsHref,
  isOperationsRange,
  rangeWording,
  type OperationsRange,
} from "@lib/operations-range"

/**
 * The range the per-period cards look back over (#268): 7 days by default,
 * or 30 days, 12 ISO weeks or 12 months. The choice lives in the address,
 * so a refresh or a shared link keeps it; the cards for the last 24 hours
 * keep comparing with the previous seven days.
 */
export function RangeSelect({
  value,
  locale,
}: Readonly<{ value: OperationsRange; locale: Locale }>) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const labelId = useId()
  return (
    <div className="flex items-center" aria-busy={isPending}>
      <span id={labelId} className="sr-only">
        {text.range}
      </span>
      <Select
        value={value}
        onValueChange={(next) => {
          if (!isOperationsRange(next)) return
          startTransition(() =>
            router.push(operationsHref(next), { scroll: false }),
          )
        }}
      >
        <Select.Trigger aria-labelledby={labelId} className="min-h-11 w-40">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {OPERATIONS_RANGES.map((range) => (
            <Select.Item key={range} value={range}>
              {rangeWording(range, locale).label}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </div>
  )
}
