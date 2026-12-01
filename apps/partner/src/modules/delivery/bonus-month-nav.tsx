import type { MouseEvent } from "react"
import { ChevronLeftMini, ChevronRightMini, Clock } from "@medusajs/icons"
import { formatExactDkk, formatText, type Locale } from "@dtc/i18n"
import type { BonusMonthView } from "@modules/delivery/bonus-months"
import {
  CARD,
  FOCUS,
  PRESSABLE,
  type DeliveryCopy,
} from "@modules/delivery/copy"
import { monthFormatter } from "@modules/delivery/format"

/**
 * Quick repeated taps step month after month: no double-tap zoom in
 * between, and no grey tap flash over the press feedback.
 */
const TAPPABLE =
  "touch-manipulation [-webkit-tap-highlight-color:transparent] select-none"

/** At most a year of columns, so each stays wide enough to tap on a phone. */
const CHART_MONTHS = 12

const shortMonthFormatter = (locale: Locale) => {
  const format = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    timeZone: "UTC",
    month: "short",
  })
  return (month: string) =>
    format.format(new Date(`${month}-01T00:00:00Z`)).replace(".", "")
}

/** A month's figure in words: the amount, or that there is none. */
const spokenAmount = (
  month: BonusMonthView,
  copy: DeliveryCopy,
  locale: Locale,
) => {
  if (month.amount === null) return copy.bonusNoAmount
  const amount = formatExactDkk(month.amount, locale)
  return month.isFinal ? amount : formatText(copy.bonusApproximate, { amount })
}

/**
 * "Your months" (#289): one column per month, oldest on the left, its height
 * the award or estimate. Each column is a link to its month, so the chart is
 * also the month picker on a phone, and each link says its month, amount
 * and status in words, so nothing depends on the picture. A provisional
 * month is lighter and has a clock; a month without an amount (no pool, or
 * no points yet) is an outlined, empty column with "–", never a bar.
 */
export function BonusMonthChart({
  months,
  selected,
  hrefOf,
  onNavigate,
  copy,
  locale,
}: {
  /** Newest first, as `bonusMonths` lists them. */
  months: BonusMonthView[]
  selected: string
  hrefOf: (month: string) => string
  /** Follows a link in place; the page holds every month. */
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
  copy: DeliveryCopy
  locale: Locale
}) {
  const shown = months.slice(0, CHART_MONTHS).reverse()
  const values = shown.map(({ amount }) =>
    amount === null ? 0 : Number(amount),
  )
  const top = Math.max(...values, 0)
  const monthName = monthFormatter(locale)
  const shortMonth = shortMonthFormatter(locale)
  return (
    <nav aria-label={copy.bonusYourMonths} className={`${CARD} p-4`}>
      <h2 className="text-mtogo-text-secondary mb-3 text-sm font-medium">
        {copy.bonusYourMonths}
      </h2>
      <ol
        className="grid h-28 items-end gap-1"
        style={{
          gridTemplateColumns: `repeat(${shown.length}, minmax(0, 3rem))`,
        }}
      >
        {shown.map((month, index) => {
          const isSelected = month.month === selected
          // Any amount, DKK 0.00 included, shows at least a sliver; only a
          // month without an amount is the empty "–" column.
          const height =
            month.amount === null
              ? undefined
              : `max(0.25rem, ${top > 0 ? (values[index] / top) * 100 : 0}%)`
          return (
            <li key={month.month} className="flex h-full min-w-0">
              <a
                href={hrefOf(month.month)}
                onClick={onNavigate}
                aria-current={isSelected ? "page" : undefined}
                aria-label={`${monthName(month.month)}: ${spokenAmount(month, copy, locale)}, ${
                  month.isFinal ? copy.bonusFinal : copy.bonusProvisionalBadge
                }`}
                className={`flex h-full w-full flex-col items-center justify-end gap-1 rounded-md px-0.5 pt-1 ${TAPPABLE} ${FOCUS} ${PRESSABLE} ${
                  isSelected
                    ? "bg-mtogo-surface-selected"
                    : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-mtogo-surface-page"
                }`}
              >
                {height ? (
                  <span
                    aria-hidden
                    className={`bg-mtogo-action-primary w-full max-w-6 rounded-t-sm ${
                      month.isFinal ? "" : "opacity-50"
                    }`}
                    style={{ height }}
                  />
                ) : (
                  <span
                    aria-hidden
                    className="border-mtogo-border-control text-mtogo-text-secondary flex h-6 w-full max-w-6 items-center justify-center rounded-sm border border-dashed text-xs"
                  >
                    –
                  </span>
                )}
                <span
                  aria-hidden
                  className={`flex h-4 items-center gap-0.5 text-[0.6875rem] leading-none ${
                    isSelected
                      ? "text-mtogo-text-primary font-semibold"
                      : "text-mtogo-text-secondary"
                  }`}
                >
                  {shortMonth(month.month)}
                </span>
                <span aria-hidden className="flex h-3 items-center">
                  {!month.isFinal && (
                    <Clock className="text-mtogo-text-secondary size-3" />
                  )}
                </span>
              </a>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * The month on screen with links to the agent's month before and after it
 * (#289), 44 px each. At the first and the current month the control stays
 * in place, dimmed and announced as unavailable, so nothing shifts.
 */
export function BonusMonthStep({
  month,
  previous,
  next,
  hrefOf,
  onNavigate,
  copy,
  locale,
}: {
  month: string
  previous: string | null
  next: string | null
  hrefOf: (month: string) => string
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
  copy: DeliveryCopy
  locale: Locale
}) {
  const monthName = monthFormatter(locale)
  const step = (
    target: string | null,
    label: string,
    Icon: typeof ChevronLeftMini,
  ) => {
    const box =
      "flex size-11 shrink-0 items-center justify-center rounded-full border"
    if (!target)
      return (
        <span
          role="link"
          aria-disabled="true"
          aria-label={label}
          className={`${box} border-mtogo-border-subtle text-mtogo-text-secondary opacity-40`}
        >
          <Icon aria-hidden />
        </span>
      )
    return (
      <a
        href={hrefOf(target)}
        onClick={onNavigate}
        aria-label={`${label}: ${monthName(target)}`}
        className={`${box} border-mtogo-border-control text-mtogo-text-primary bg-mtogo-surface-card ${TAPPABLE} ${FOCUS} ${PRESSABLE} [@media(hover:hover)_and_(pointer:fine)]:hover:bg-mtogo-surface-page`}
      >
        <Icon aria-hidden />
      </a>
    )
  }
  return (
    <div className="flex items-center justify-between gap-3">
      {step(previous, copy.bonusPreviousMonth, ChevronLeftMini)}
      <h2
        aria-live="polite"
        className="text-mtogo-text-primary min-w-0 text-center text-lg font-semibold"
      >
        {monthName(month)}
      </h2>
      {step(next, copy.bonusNextMonth, ChevronRightMini)}
    </div>
  )
}
