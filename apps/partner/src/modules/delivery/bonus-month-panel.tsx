"use client"

import type { MouseEvent } from "react"
import { useSearchParams } from "next/navigation"
import { Clock } from "@medusajs/icons"
import {
  formatBonusPoints,
  formatExactDkk,
  formatText,
  type Locale,
} from "@dtc/i18n"
import { BonusDeliveries } from "@modules/delivery/bonus-deliveries"
import {
  BonusMonthChart,
  BonusMonthStep,
} from "@modules/delivery/bonus-month-nav"
import {
  DELIVERY_SORTS,
  parseDeliverySort,
  selectBonusMonth,
  sortBonusDeliveries,
  type BonusMonthView,
  type DeliverySort,
} from "@modules/delivery/bonus-months"
import {
  CARD,
  FOCUS,
  PRESSABLE,
  type DeliveryCopy,
} from "@modules/delivery/copy"
import { dateTimeFormatter } from "@modules/delivery/format"

/**
 * Follows a month or sort link in place (#289): the page already holds
 * every month from one read, so it only changes the address, which
 * `useSearchParams` reads. A provisional month is calculated on every read
 * and never kept (#243), so asking the server again took as long as the
 * first load. A click with a modifier (new tab or window) is left alone, and
 * without JavaScript the links still load the page.
 */
function followLink(
  event: MouseEvent<HTMLAnchorElement>,
  { replace = false } = {},
) {
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return
  event.preventDefault()
  const href = event.currentTarget.href
  if (replace) window.history.replaceState(null, "", href)
  else window.history.pushState(null, "", href)
}

/**
 * The agent's Bonus months, one at a time: the year's final awards, the
 * months chart, the month step, the month's figures and its deliveries.
 */
export function BonusMonthPanel({
  months,
  finalTotal,
  copy,
  locale,
}: {
  /** Newest first, as `bonusMonths` lists them. */
  months: BonusMonthView[]
  finalTotal: { year: number; amount: string }
  copy: DeliveryCopy
  locale: Locale
}) {
  // Read from the address, so Back and Forward step through the months.
  const params = useSearchParams()
  const { shown, previous, next } = selectBonusMonth(
    months,
    params.get("month") ?? undefined,
  )
  const sort = parseDeliverySort(params.get("sort") ?? undefined)
  const current = months[0].month
  /** The address of a month and order; the defaults are left out. */
  const hrefOf = (month: string, order: DeliverySort = sort) => {
    const query = new URLSearchParams()
    if (month !== current) query.set("month", month)
    if (order !== "newest") query.set("sort", order)
    const search = query.toString()
    return search ? `/delivery/bonus?${search}` : "/delivery/bonus"
  }
  return (
    <>
      <p className="text-mtogo-text-secondary text-sm tabular-nums">
        {copy.bonusYearTotal} {finalTotal.year}:{" "}
        <span className="text-mtogo-text-primary font-semibold">
          {formatExactDkk(finalTotal.amount, locale)}
        </span>
      </p>
      {months.length > 1 && (
        <BonusMonthChart
          months={months}
          selected={shown.month}
          hrefOf={(month) => hrefOf(month)}
          onNavigate={followLink}
          copy={copy}
          locale={locale}
        />
      )}
      <BonusMonthStep
        month={shown.month}
        previous={previous}
        next={next}
        hrefOf={(month) => hrefOf(month)}
        onNavigate={followLink}
        copy={copy}
        locale={locale}
      />
      <MonthFigures month={shown} copy={copy} locale={locale} />
      <div className="text-mtogo-text-secondary flex flex-col gap-1 text-sm">
        {shown.isFinal && <p>{copy.bonusRounding}</p>}
        <p>{copy.bonusOnTopOfSalary}</p>
      </div>
      <section
        aria-labelledby="bonus-deliveries"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="bonus-deliveries"
            className="text-mtogo-text-primary text-lg font-semibold"
          >
            {copy.bonusDeliveries}
          </h2>
          {shown.deliveries.length > 1 && (
            <SortControl
              sort={sort}
              hrefOf={(order) => hrefOf(shown.month, order)}
              onNavigate={(event) => followLink(event, { replace: true })}
              copy={copy}
            />
          )}
        </div>
        {shown.deliveries.length === 0 ? (
          <p className={`${CARD} text-mtogo-text-secondary p-4 text-base`}>
            {shown.month === current ? copy.bonusEmpty : copy.bonusMonthEmpty}
          </p>
        ) : (
          <BonusDeliveries
            deliveries={sortBonusDeliveries(shown.deliveries, sort)}
            isFinal={shown.isFinal}
            heading="h3"
            copy={copy}
            locale={locale}
          />
        )}
      </section>
    </>
  )
}

/** The month's status, its amount as the page's largest figure, and what it is based on. */
function MonthFigures({
  month,
  copy,
  locale,
}: {
  month: BonusMonthView
  copy: DeliveryCopy
  locale: Locale
}) {
  const date = dateTimeFormatter(locale)
  const dkk = (amount: string) => formatExactDkk(amount, locale)
  const headline = (() => {
    if (month.isFinal)
      return month.hasPool && month.amount !== null
        ? formatText(copy.bonusAward, { amount: dkk(month.amount) })
        : copy.bonusFinalNoPool
    if (month.amount !== null)
      return formatText(copy.bonusApproximate, { amount: dkk(month.amount) })
    if (!month.hasPool) return copy.bonusNoPool
    return copy.bonusNoPoints
  })()
  const isAmount = month.amount !== null
  return (
    <div className={`${CARD} flex flex-col gap-2 break-words p-4`}>
      {month.isFinal ? (
        <span className="bg-mtogo-surface-selected text-mtogo-text-primary self-start rounded-full px-2.5 py-0.5 text-xs font-medium">
          {copy.bonusFinal}
        </span>
      ) : (
        <span className="border-mtogo-border-control text-mtogo-text-secondary flex items-center gap-1 self-start rounded-full border px-2 py-0.5 text-xs font-medium">
          <Clock aria-hidden className="size-3.5" />
          {copy.bonusProvisionalBadge}
        </span>
      )}
      <p
        className={`text-mtogo-text-primary font-semibold tabular-nums ${
          isAmount ? "text-3xl tracking-tight" : "text-lg"
        }`}
      >
        {headline}
      </p>
      {month.isFinal && !month.hasPool && (
        <p className="text-mtogo-text-secondary text-sm">
          {copy.bonusFinalNoPoolReason}
        </p>
      )}
      <p className="text-mtogo-text-secondary text-sm tabular-nums">
        {month.points !== null &&
          `${formatBonusPoints(month.points, locale)} ${copy.bonusPoints} · `}
        {formatText(copy.bonusDeliveryCount, { count: month.deliveryCount })}
      </p>
      <p className="text-mtogo-text-secondary text-sm tabular-nums">
        {month.isFinal
          ? `${copy.bonusFinalized}: ${date(month.at)}`
          : formatText(copy.bonusMonthProvisional, { time: date(month.at) })}
      </p>
    </div>
  )
}

/** Newest or most points first: two links, the chosen one marked. */
function SortControl({
  sort,
  hrefOf,
  onNavigate,
  copy,
}: {
  sort: DeliverySort
  hrefOf: (sort: DeliverySort) => string
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
  copy: DeliveryCopy
}) {
  const label = { newest: copy.bonusSortNewest, points: copy.bonusSortPoints }
  return (
    <nav
      aria-label={copy.bonusSort}
      className="border-mtogo-border-control bg-mtogo-surface-card flex rounded-full border p-0.5"
    >
      {DELIVERY_SORTS.map((option) => (
        <a
          key={option}
          href={hrefOf(option)}
          onClick={onNavigate}
          aria-current={option === sort ? "true" : undefined}
          className={`flex min-h-11 items-center rounded-full px-3 text-sm font-medium ${FOCUS} ${PRESSABLE} ${
            option === sort
              ? "bg-mtogo-surface-selected text-mtogo-text-primary"
              : "text-mtogo-text-secondary"
          }`}
        >
          {label[option]}
        </a>
      ))}
    </nav>
  )
}
