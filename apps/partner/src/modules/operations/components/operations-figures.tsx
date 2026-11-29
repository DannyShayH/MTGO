import type { ReactNode } from "react"
import {
  formatOperationsAverage,
  formatOperationsDuration,
  formatOperationsMoment,
  formatOperationsRate,
  formatText,
  operationsChangeText,
  operationsExclusionText,
  operationsHourLabels,
  operationsBusiestText,
  operationsWeekdayOf,
  operationsIncludedText,
  RESTAURANT_OPERATIONS_TEXT,
  type Locale,
} from "@dtc/i18n"
import { Container, Heading, Text, clx } from "@medusajs/ui"
import { CountBars, LegendKey, TimeBars, formatCount } from "@dtc/charts"
import type {
  CancellationCategory,
  RestaurantOperations,
  UnfulfilledCause,
} from "@lib/data/operations"
import {
  periodLabel,
  periodSpan,
  periodTick,
  rangeWording,
  type PeriodUnit,
  type RangePeriod,
} from "@lib/operations-range"
import { ChartNumbers, NO_VALUE } from "./chart-numbers"
import { ProcessingChart } from "./processing-chart"
import { BusyHoursBody } from "./busy-hours"

type Props = Readonly<{ figures: RestaurantOperations; locale: Locale }>
type OperationsText = (typeof RESTAURANT_OPERATIONS_TEXT)[Locale]

/**
 * The order causes are listed in everywhere, the party they lie with first
 * (Customer, then Restaurant, then MTOGO), so a number sits in the same
 * place in the cancellations and the Unfulfilled chart.
 */
const CAUSE_ORDER: readonly UnfulfilledCause[] = [
  "customer_cancelled",
  "restaurant_rejected",
  "acceptance_timeout",
  "unassigned_timeout",
  "operator_cancelled",
  "delivery_failed",
]
const inCauseOrder = <Row extends { category: CancellationCategory }>(
  rows: Row[],
) =>
  [...rows].sort(
    (a, b) => CAUSE_ORDER.indexOf(a.category) - CAUSE_ORDER.indexOf(b.category),
  )

/** A card that names what it counts, for which Orders, and its headline. */
function Card({
  id,
  title,
  description,
  headline,
  children,
  className,
}: Readonly<{
  id: string
  title: string
  description: string
  headline?: ReactNode
  children: ReactNode
  className?: string
}>) {
  return (
    <Container
      role="region"
      aria-labelledby={id}
      className={clx(
        "rounded-card flex min-w-0 flex-col divide-y p-0",
        className,
      )}
    >
      <div className="flex flex-col gap-y-3 px-4 py-4 sm:px-6">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading level="h3" id={id}>
            {title}
          </Heading>
          <Text size="small" className="text-ui-fg-subtle max-w-prose">
            {description}
          </Text>
        </div>
        {headline}
      </div>
      {children}
    </Container>
  )
}

function Headline({
  value,
  unit,
  isMuted = false,
}: Readonly<{ value: string; unit?: string; isMuted?: boolean }>) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5">
      {/* The card's one number, above Medusa's type scale so it leads. */}
      <span
        className={clx(
          "text-[1.75rem] font-medium leading-8 tracking-tight tabular-nums",
          isMuted ? "text-ui-fg-muted" : "text-ui-fg-base",
        )}
      >
        {value}
      </span>
      {unit && (
        <Text size="small" className="text-ui-fg-subtle">
          {unit}
        </Text>
      )}
    </div>
  )
}

/**
 * A small trend line, rising for an improvement and falling for a decline.
 * It repeats what the words say, so it is hidden from screen readers.
 */
function TrendIcon({ direction }: Readonly<{ direction: "down" | "up" }>) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={clx("shrink-0", direction === "up" && "-scale-y-100")}
    >
      <polyline points="1.5,4.5 6,9 8.5,6.5 14.5,12.5" />
      <polyline points="10,12.5 14.5,12.5 14.5,8" />
    </svg>
  )
}

/**
 * The change in processing time against the previous seven days. Faster is
 * an improvement (success colours, a rising line), slower is a decline
 * (warning colours, a falling line). No change or no comparison stays plain
 * text.
 * The words always say faster or slower; colour never carries it alone.
 */
function ChangeBadge({
  change,
  children,
}: Readonly<{ change: number | null; children: ReactNode }>) {
  if (!change)
    return (
      <Text size="small" className="text-ui-fg-subtle tabular-nums">
        {children}
      </Text>
    )
  const isFaster = change < 0
  return (
    <p
      className={clx(
        "txt-compact-small-plus inline-flex items-start gap-x-1.5 rounded-md px-2 py-1.5 tabular-nums",
        isFaster
          ? "bg-mtogo-status-success-surface text-mtogo-status-success-text"
          : "bg-mtogo-status-warning-surface text-mtogo-status-warning-text",
      )}
    >
      <TrendIcon direction={isFaster ? "up" : "down"} />
      <span>{children}</span>
    </p>
  )
}

/** A group of cards sharing one period, named once above them. */
export function PeriodSection({
  id,
  title,
  period,
  action,
  children,
}: Readonly<{
  id: string
  title: string
  period: string
  /** A control in the heading row, such as the range it chooses (#268). */
  action?: ReactNode
  children: ReactNode
}>) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Heading level="h2" id={id}>
            {title}
          </Heading>
          <Text size="small" className="text-ui-fg-muted tabular-nums">
            {period}
          </Text>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

const numbersLabels = (text: OperationsText) => ({
  showLabel: text.show_numbers,
  hideLabel: text.hide_numbers,
})

/** Open Orders by stage, the total in the header and the stages as bars. */
export function OpenOrdersCard({ figures, locale }: Props) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { open_orders: open } = figures
  const rows = open.stages.map(({ stage, count }) => ({
    key: stage,
    label: text[`stage_${stage}`],
    count,
  }))
  return (
    <Card
      id="operations-open-orders"
      title={text.open_orders}
      description={text.open_orders_hint}
      headline={
        <Headline
          value={formatCount(open.total, locale)}
          unit={text.open_count}
        />
      }
    >
      {/* Capped inside the padding, so the divider above stays full width
          and a count of 1 is not drawn across a whole desktop. */}
      <div className="px-4 pb-2 pt-4 sm:px-6">
        <CountBars
          rows={rows}
          names="above"
          className="max-w-3xl"
          locale={locale}
        />
      </div>
      <ChartNumbers
        caption={formatText(text.open_orders_caption, {
          time: formatOperationsMoment(figures.as_of, locale),
          total: formatCount(open.total, locale),
        })}
        categoryHeader={text.stage}
        valueHeader={[text.open_count]}
        rows={rows.map(({ key, label, count }) => ({
          key,
          label,
          values: [formatCount(count, locale)],
        }))}
        footer={[
          {
            label: text.total,
            value: [formatCount(open.total, locale)],
          },
        ]}
        {...numbersLabels(text)}
      />
    </Card>
  )
}

/** The Orders placed in the last 24 hours and those now cancelled. */
export function PlacementsCard({ figures, locale }: Props) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { placements } = figures
  return (
    <Card
      id="operations-placements"
      title={text.placements}
      description={text.placements_hint}
      headline={
        <Headline
          value={formatCount(placements.total, locale)}
          unit={text.placed_count}
        />
      }
    >
      <dl className="flex flex-1 flex-col gap-y-2 px-4 py-4 sm:px-6">
        <div className="flex items-baseline justify-between gap-x-3 pb-1">
          <dt>
            <Text size="small" weight="plus">
              {text.cancelled}
            </Text>
          </dt>
          <dd>
            <Text size="small" weight="plus" className="tabular-nums">
              {formatCount(placements.cancelled.total, locale)}
            </Text>
          </dd>
        </div>
        {inCauseOrder(placements.cancelled.categories).map(
          ({ category, count }) => (
            <div
              key={category}
              className="flex items-baseline justify-between gap-x-3"
            >
              <dt className="min-w-0">
                <Text size="small" className="text-ui-fg-subtle">
                  {text[`category_${category}`]}
                </Text>
              </dt>
              <dd>
                <Text
                  size="small"
                  className={clx(
                    "tabular-nums",
                    count === 0 && "text-ui-fg-muted",
                  )}
                >
                  {formatCount(count, locale)}
                </Text>
              </dd>
            </div>
          ),
        )}
      </dl>
    </Card>
  )
}

/**
 * Placements in each of the last 24 Copenhagen clock hours. The current
 * hour is marked "so far", and the repeated hour on the night the clocks go
 * back carries its UTC offset.
 */
export function OrdersPerHourCard({
  figures,
  locale,
  className,
}: Props & { className?: string }) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { orders_per_hour: perHour } = figures
  const labels = operationsHourLabels(perHour.hours, locale)
  const bars = perHour.hours.map((hour) => {
    const isRepeated =
      perHour.hours.filter((other) => other.local_time === hour.local_time)
        .length > 1
    return {
      key: hour.starts_at,
      tick: hour.local_time,
      notes: [
        ...(isRepeated ? [hour.utc_offset] : []),
        ...(hour.is_current ? [text.so_far] : []),
      ],
      count: hour.count,
      isPartial: hour.is_current,
      isAlwaysLabelled: isRepeated || hour.is_current,
    }
  })
  // The busiest hour, the earlier one on a tie, named without "so far".
  const peakIndex = perHour.hours.reduce(
    (best, { count }, index) =>
      count > (perHour.hours[best]?.count ?? 0) ? index : best,
    -1,
  )
  const peak =
    peakIndex >= 0
      ? operationsHourLabels(
          perHour.hours.map((hour) => ({ ...hour, is_current: false })),
          locale,
        )[peakIndex]
      : null
  return (
    <Card
      id="operations-orders-per-hour"
      title={text.orders_per_hour}
      description={formatText(text.orders_per_hour_hint, {
        from: perHour.hours[0].local_time,
      })}
      className={className}
      headline={
        peak ? (
          <Headline
            value={formatCount(perHour.hours[peakIndex].count, locale)}
            unit={formatText(text.peak, { hour: peak })}
          />
        ) : (
          <Headline value={text.no_orders} isMuted />
        )
      }
    >
      <TimeBars
        className="px-4 py-4 sm:px-6"
        height={200}
        tickSpacing={44}
        narrowCounts="none"
        bars={bars}
        locale={locale}
        legend={
          <>
            <LegendKey mark="bar">{text.hour_key}</LegendKey>
            <LegendKey mark="partial">{text.current_hour_key}</LegendKey>
          </>
        }
      />
      <ChartNumbers
        caption={formatText(text.orders_per_hour_caption, {
          from: formatOperationsMoment(perHour.period.starts_at, locale),
          to: formatOperationsMoment(perHour.period.ends_at, locale),
        })}
        categoryHeader={text.hour}
        valueHeader={[text.orders]}
        rows={perHour.hours.map((hour, index) => ({
          key: hour.starts_at,
          label: labels[index],
          values: [formatCount(hour.count, locale)],
        }))}
        footer={[
          {
            label: text.total,
            value: [formatCount(perHour.total, locale)],
          },
        ]}
        {...numbersLabels(text)}
      />
    </Card>
  )
}

/**
 * Placements in each complete Copenhagen period of the chosen range (#264,
 * #268): days, ISO weeks or months, with the average per period
 * (ADR-0015) drawn as a dashed line and named on it.
 */
export function PlacementsPerDayCard({ figures, locale }: Props) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { placements_per_day: perPeriod } = figures
  const { unit, periods } = perPeriod
  const wording = rangeWording(perPeriod.range, locale)
  const average = formatOperationsAverage(perPeriod.average_per_period, locale)
  const bars = periods.map((period) => ({
    key: period.starts_on,
    ...periodTick(period, unit, periods.length, locale),
    count: period.count,
  }))
  return (
    <Card
      id="operations-placements-per-day"
      title={wording.placementsTitle}
      description={wording.placementsHint}
      headline={<Headline value={average} unit={wording.each} />}
    >
      <TimeBars
        className="px-4 py-4 sm:px-6"
        height={200}
        tickSpacing={44}
        narrowCounts="none"
        bars={bars}
        average={perPeriod.average_per_period}
        locale={locale}
        legend={
          <>
            <LegendKey mark="bar">{text.day_key}</LegendKey>
            <LegendKey mark="line">
              {wording.averageKey}: {average}
            </LegendKey>
          </>
        }
      />
      <ChartNumbers
        caption={formatText(text.placements_per_period_caption, {
          unit: wording.unitWord,
          ...captionSpan(periods, unit, locale),
          average: wording.averageName,
        })}
        categoryHeader={wording.header}
        valueHeader={[text.orders]}
        rows={periods.map((period) => ({
          key: period.starts_on,
          label: periodLabel(period, unit, locale),
          values: [formatCount(period.count, locale)],
        }))}
        footer={[
          {
            label: text.total,
            value: [formatCount(perPeriod.total, locale)],
          },
          { label: text.average, value: [average] },
        ]}
        {...numbersLabels(text)}
      />
    </Card>
  )
}

/** The first and last period of a range, as a caption names them. */
const captionSpan = (
  periods: RangePeriod[],
  unit: PeriodUnit,
  locale: Locale,
) => {
  return {
    first: periodSpan(periods[0], unit, locale),
    last: periodSpan(periods.at(-1)!, unit, locale),
  }
}

/**
 * Order processing time for the Orders handed over in the last 24 hours,
 * against the previous seven days whatever the range (#268).
 * The words say faster or slower; colour never carries it alone.
 */
export function ProcessingTimeCard({
  figures,
  locale,
  className,
}: Props & { className?: string }) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const measure = figures.processing_time
  const duration = formatOperationsDuration(measure.average_seconds, locale)
  const change = measure.change_from_previous_7_days_percent
  return (
    <Card
      id="operations-processing-time"
      className={className}
      title={text.processing_time}
      description={text.processing_time_hint}
      headline={
        <Headline
          value={duration ?? text.no_average}
          unit={duration ? text.on_average : undefined}
          isMuted={!duration}
        />
      }
    >
      {/* Grows when the card is stretched beside a taller one. */}
      <div className="flex flex-1 flex-col items-start gap-y-3 px-4 py-4 sm:px-6">
        <Text size="small" className="text-ui-fg-subtle tabular-nums">
          {operationsIncludedText(measure.included, locale)} ·{" "}
          {operationsExclusionText(measure.exclusions, locale)}
        </Text>
        <ChangeBadge change={change}>
          {operationsChangeText(
            change,
            measure.previous_7_days_average_seconds,
            locale,
          )}
        </ChangeBadge>
      </div>
    </Card>
  )
}

/**
 * The Unfulfilled Order rate among the Orders placed in the last 24 hours,
 * by the party each cause lies with, with the Orders still open apart: they
 * are in neither number of the rate.
 */
export function UnfulfilledOrdersCard({
  figures,
  locale,
  className,
}: Props & { className?: string }) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const unfulfilled = figures.unfulfilled_orders
  const stillOpen =
    unfulfilled.exclusions.find(({ reason }) => reason === "still_open")
      ?.count ?? 0
  const rate = formatOperationsRate(unfulfilled.rate_percent, locale)
  const rows = unfulfilled.causes.map(({ cause, count }) => ({
    key: cause,
    label: text[`category_${cause}`],
    count,
  }))
  return (
    <Card
      id="operations-unfulfilled"
      className={className}
      title={text.unfulfilled}
      description={text.unfulfilled_hint}
      headline={
        <div className="flex flex-col gap-y-1">
          <Headline
            value={rate ?? text.no_rate}
            unit={rate ? text.unfulfilled_rate : undefined}
            isMuted={!rate}
          />
          <Text size="small" className="text-ui-fg-subtle tabular-nums">
            {unfulfilled.ended
              ? formatText(text.rate_line, {
                  unfulfilled: formatCount(unfulfilled.unfulfilled, locale),
                  ended: formatCount(unfulfilled.ended, locale),
                })
              : text.no_rate_line}
          </Text>
        </div>
      }
    >
      <dl className="flex flex-wrap items-start gap-x-8 gap-y-3 px-4 py-3 sm:px-6">
        {unfulfilled.groups.map(({ group, count }) => (
          <div key={group} className="flex flex-col">
            <dt>
              <Text size="small" className="text-ui-fg-subtle">
                {text[`group_${group}`]}
              </Text>
            </dt>
            <dd>
              <Text size="large" weight="plus" className="tabular-nums">
                {formatCount(count, locale)}
              </Text>
            </dd>
          </div>
        ))}
        {/* Apart from the parties: these Orders have not ended. */}
        <div className="border-ui-border-base flex flex-col sm:ml-auto sm:border-l sm:pl-8">
          <dt>
            <Text size="small" className="text-ui-fg-subtle">
              {text.still_open_label}
            </Text>
          </dt>
          <dd className="flex items-baseline gap-x-1.5">
            <Text size="large" weight="plus" className="tabular-nums">
              {formatCount(stillOpen, locale)}
            </Text>
            <Text size="xsmall" className="text-ui-fg-muted">
              {text.not_in_rate}
            </Text>
          </dd>
        </div>
      </dl>
      {/* Capped inside the padding, so the divider above stays full width
          and a count of 1 is not drawn across a whole desktop. */}
      {/* Takes any height the row gives the card, so the toggle stays at
          the bottom beside the stacked cards. */}
      <div className="flex-1 px-4 pb-2 pt-4 sm:px-6">
        <CountBars
          rows={rows}
          names="above"
          className="max-w-3xl"
          locale={locale}
        />
      </div>
      <ChartNumbers
        caption={formatText(text.unfulfilled_caption, {
          from: formatOperationsMoment(unfulfilled.period.starts_at, locale),
          to: formatOperationsMoment(unfulfilled.period.ends_at, locale),
          unfulfilled: formatCount(unfulfilled.unfulfilled, locale),
          ended: formatCount(unfulfilled.ended, locale),
          open: formatCount(stillOpen, locale),
        })}
        categoryHeader={text.cause}
        valueHeader={[text.unfulfilled_count]}
        rows={rows.map(({ key, label, count }) => ({
          key,
          label,
          values: [formatCount(count, locale)],
        }))}
        footer={[
          {
            label: text.total,
            value: [formatCount(unfulfilled.unfulfilled, locale)],
          },
        ]}
        {...numbersLabels(text)}
      />
    </Card>
  )
}

/**
 * Order processing time in each complete Copenhagen period of the chosen
 * range (#268), by the period of the handover, with the range's average as
 * the headline. Its description names the range chosen above. A period
 * without handovers is a gap in the line and "–" in the table, never zero.
 */
export function ProcessingPerPeriodCard({ figures, locale }: Props) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { times_per_day: perPeriod } = figures
  const { unit, periods } = perPeriod
  const wording = rangeWording(perPeriod.range, locale)
  const average = formatOperationsDuration(
    perPeriod.processing_time.average_seconds,
    locale,
  )
  return (
    <Card
      id="operations-processing-per-period"
      title={wording.processingTitle}
      description={formatText(text.processing_per_period_hint, {
        unit: wording.unitWord,
        range: wording.label,
      })}
      headline={
        <div className="flex flex-col gap-y-1">
          <Headline
            value={average ?? text.no_average}
            unit={average ? text.on_average : undefined}
            isMuted={!average}
          />
          <Text size="small" className="text-ui-fg-subtle tabular-nums">
            {operationsIncludedText(perPeriod.processing_time.included, locale)}{" "}
            ·{" "}
            {operationsExclusionText(
              perPeriod.processing_time.exclusions,
              locale,
            )}
          </Text>
        </div>
      }
    >
      <ProcessingChart
        legend={`${text.processing_key} · ${formatText(text.no_handovers_note, { unit: wording.unitWord })}`}
        minutesUnit={text.minutes_unit}
        points={periods.map((period) => ({
          key: period.starts_on,
          ...periodTick(period, unit, periods.length, locale),
          minutes:
            period.processing_time.average_seconds === null
              ? null
              : Math.round(period.processing_time.average_seconds / 60),
        }))}
      />
      <ChartNumbers
        caption={formatText(text.processing_per_period_caption, {
          unit: wording.unitWord,
          range: wording.label,
          ...captionSpan(periods, unit, locale),
        })}
        categoryHeader={wording.header}
        valueHeader={[text.processing_time, text.orders]}
        rows={periods.map((period) => ({
          key: period.starts_on,
          label: periodLabel(period, unit, locale),
          values: [
            formatOperationsDuration(
              period.processing_time.average_seconds,
              locale,
            ) ?? NO_VALUE,
            formatCount(period.processing_time.included, locale),
          ],
        }))}
        footer={[
          {
            label: text.average,
            value: [
              average ?? NO_VALUE,
              formatCount(perPeriod.processing_time.included, locale),
            ],
          },
        ]}
        {...numbersLabels(text)}
      />
    </Card>
  )
}

/**
 * Busy hours (#269): the average Orders placed in each Copenhagen clock
 * hour of each weekday over the four complete ISO weeks before the current
 * one, with the operator's definition. The headline names the busiest hour;
 * a phone starts on the weekday it is in Copenhagen when calculated.
 */
export function BusyHoursCard({ figures, locale }: Props) {
  const text = RESTAURANT_OPERATIONS_TEXT[locale]
  const { busy_hours: busy } = figures
  return (
    <Card
      id="operations-busy-hours"
      title={text.busy_hours_card}
      description={text.busy_hours_hint}
      headline={
        <Text size="small" weight="plus">
          {operationsBusiestText(busy.busiest, locale)}
        </Text>
      }
    >
      <BusyHoursBody
        busy={busy}
        today={operationsWeekdayOf(figures.as_of)}
        locale={locale}
      />
    </Card>
  )
}
