"use client"

import {
  createContext,
  useContext,
  useId,
  useOptimistic,
  useTransition,
  type ReactNode,
} from "react"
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
import { RangeCardsSkeleton } from "./operations-skeleton"

type RangeTransition = ReturnType<typeof useTransition>

const RangeTransitionContext = createContext<RangeTransition | null>(null)

/** The shared transition; the select and cards are always inside its provider. */
function useRangeTransition(): RangeTransition {
  const transition = useContext(RangeTransitionContext)
  if (!transition)
    throw new Error("Range select and cards need a RangeTransitionProvider")
  return transition
}

/**
 * Shares the range change's transition between the select and the cards it
 * changes (#287), so the cards show their skeleton the moment another range
 * is chosen, while Now, the last 24 hours and Busy hours stay in place.
 */
export function RangeTransitionProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const transition = useTransition()
  return (
    <RangeTransitionContext.Provider value={transition}>
      {children}
    </RangeTransitionContext.Provider>
  )
}

/** The range's cards, or their skeleton while another range is calculated. */
export function RangeCards({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  const [isPending] = useRangeTransition()
  return isPending ? <RangeCardsSkeleton label={label} /> : <>{children}</>
}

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
  const [isPending, startTransition] = useRangeTransition()
  // The chosen range shows at once, while its figures are calculated.
  const [shown, setShown] = useOptimistic(value)
  const labelId = useId()
  return (
    <div className="flex items-center" aria-busy={isPending}>
      <span id={labelId} className="sr-only">
        {text.range}
      </span>
      <Select
        value={shown}
        onValueChange={(next) => {
          if (!isOperationsRange(next)) return
          startTransition(() => {
            setShown(next)
            router.push(operationsHref(next), { scroll: false })
          })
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
