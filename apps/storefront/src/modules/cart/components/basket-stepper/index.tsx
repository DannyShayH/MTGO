"use client"

import { CUSTOMER_MENU_TEXT, cartRefusalToast, type Locale } from "@dtc/i18n"
import { deleteLineItem, updateLineItem } from "@lib/data/cart"
import { basketChangeRefreshesPage } from "@lib/util/basket-refresh"
import { quantityAfterAdd } from "@lib/util/basket-line"
import { beginCartChange, notifyCartUpdated } from "@lib/util/cart-events"
import { Minus, Plus, Trash } from "@medusajs/icons"
import { toast } from "@medusajs/ui"
import { clx } from "@modules/common/components/ui"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

export const MAX_DISH_QUANTITY = 99

/** Press feedback shared by the basket's pill controls. */
export const basketPressable =
  "transition-[background-color,transform] duration-150 ease-out-strong active:scale-[0.97] motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mtogo-focus-ring"

const stepButton = clx(
  "inline-flex size-11 items-center justify-center rounded-full text-mtogo-text-link disabled:text-mtogo-text-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:bg-mtogo-surface-card",
  basketPressable,
)

/**
 * One basket line's quantity: minus (a trash at one), the count and plus.
 * Taps show at once and the count ticks in; each tap sends the wanted
 * quantity, so a quick run of taps ends on the right number. The header badge
 * and phone basket bar count each tap at once (#203). A failure puts the count
 * back and says so in a toast. Taps made while the line is still being added
 * count on screen at once and are sent once the line exists (#326); if the
 * add fails, they are taken back with it.
 */
export default function BasketStepper({
  lineId,
  quantity,
  dishName,
  locale,
  onSettled,
  unitPrice = 0,
  className,
}: {
  /** Null while the line is still being added: shown, but not yet changeable. */
  lineId: string | null
  /** What the server holds now. */
  quantity: number
  dishName: string
  locale: Locale
  /** Called with the saved quantity; 0 means the line was removed. */
  onSettled?: (quantity: number) => void
  /** Moves the basket bar's total with the count; without it only the count moves. */
  unitPrice?: number
  className?: string
}) {
  const text = CUSTOMER_MENU_TEXT[locale]
  const label = (key: string) => text[key].replace("{dish}", dishName)
  // Only the basket page shows the basket from its server render (#266).
  const isPageRefreshed = basketChangeRefreshesPage(usePathname())
  const [shown, setShown] = useState(quantity)
  const [saved, setSaved] = useState(quantity)
  // Taps still on their way. Until the last one is answered, a quantity from
  // an earlier tap (or the basket page's render of it) must not replace the
  // count the Customer tapped to, or it would tick back and forth.
  const [tapsOnTheirWay, setTapsOnTheirWay] = useState(0)
  const lastTap = useRef<number | null>(null)
  if (saved !== quantity) {
    setSaved(quantity)
    if (tapsOnTheirWay === 0) setShown(quantity)
  }

  const isAdding = lineId === null
  type CartChange = ReturnType<typeof beginCartChange>
  // Taps made while the line is being added: the quantity tapped to, and
  // their counts on the badge, settled or taken back once the add answers.
  const queued = useRef<{ wanted: number; changes: CartChange[] } | null>(null)

  const save = useCallback(
    async (id: string, next: number, counted: CartChange[]) => {
      lastTap.current = next
      setTapsOnTheirWay((count) => count + 1)
      const result = await (
        next === 0
          ? deleteLineItem(id, { isPageRefreshed })
          : updateLineItem({ lineId: id, quantity: next, isPageRefreshed })
      ).catch(() => ({ error: { code: "order_not_placed" as const } }))
      setTapsOnTheirWay((count) => count - 1)
      if (!("error" in result)) {
        // Only the last tap's quantity is the one to keep.
        if (lastTap.current === next) onSettled?.(next)
        counted.forEach((change) => change.settle())
        notifyCartUpdated(result.cart)
        return
      }
      const refused = result
      counted.forEach((change) => change.fail())
      setShown(saved)
      // The basket may have changed elsewhere (a line removed in the header
      // basket, another tab), so every basket display reads it again (#266).
      notifyCartUpdated()
      // A basket held by another change says so; anything else keeps the
      // stepper's own explanation (#252).
      const { title, description } =
        refused.error.code === "cart_busy"
          ? cartRefusalToast("cart_busy", locale)
          : {
              title: text.basket_update_error_title,
              description: text.basket_update_error_note,
            }
      toast.error(title, { description })
    },
    [isPageRefreshed, locale, onSettled, saved, text],
  )

  const change = (next: number) => {
    const step = next - shown
    setShown(next)
    const counted = beginCartChange(
      { count: step, total: step * unitPrice },
      // At zero the line goes, so the basket hides it at the tap (#252).
      { removesLine: next === 0 && lineId ? lineId : undefined },
    )
    if (!lineId) {
      // The queue counts as one tap on its way until the line exists.
      if (!queued.current) setTapsOnTheirWay((count) => count + 1)
      queued.current = {
        wanted: next,
        changes: [...(queued.current?.changes ?? []), counted],
      }
      return
    }
    void save(lineId, next, [counted])
  }

  // The add answered with its line: send what was tapped meanwhile.
  useEffect(() => {
    if (!lineId || !queued.current) return
    const { wanted, changes } = queued.current
    queued.current = null
    setTapsOnTheirWay((count) => count - 1)
    const next = quantityAfterAdd(quantity, wanted)
    if (next === null) changes.forEach((change) => change.settle())
    else void save(lineId, next, changes)
  }, [lineId, quantity, save])

  // A failed add removes the stepper: its queued taps are taken back.
  useEffect(
    () => () => {
      queued.current?.changes.forEach((change) => change.fail())
      queued.current = null
    },
    [],
  )

  return (
    <div
      role="group"
      aria-label={dishName}
      aria-busy={isAdding}
      className={clx(
        "inline-flex h-11 shrink-0 items-center rounded-full bg-mtogo-surface-selected text-mtogo-text-primary",
        className,
      )}
      data-testid="dish-quantity-stepper"
    >
      <button
        type="button"
        className={stepButton}
        aria-label={label(shown === 1 ? "remove_label" : "decrease_label")}
        onClick={() => change(shown - 1)}
        data-testid="dish-quantity-decrease"
      >
        {shown === 1 ? <Trash /> : <Minus />}
      </button>
      <span
        className="min-w-7 overflow-hidden text-center text-base font-semibold tabular-nums"
        aria-live="polite"
        data-testid="dish-quantity"
      >
        <span
          key={shown}
          aria-hidden="true"
          className="inline-block motion-safe:animate-tick"
        >
          {shown}
        </span>
        <span className="sr-only">
          {text.in_basket_label.replace("{count}", String(shown))}
        </span>
      </span>
      <button
        type="button"
        className={stepButton}
        disabled={shown >= MAX_DISH_QUANTITY}
        aria-label={label("increase_label")}
        onClick={() => change(shown + 1)}
        data-testid="dish-quantity-increase"
      >
        <Plus />
      </button>
    </div>
  )
}
