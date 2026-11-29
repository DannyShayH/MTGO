import { Container, Heading, Text, clx } from "@medusajs/ui"
import { useId, type ReactNode } from "react"
import {
  formatCount,
  HourHeatmap,
  LegendKey,
  TimeBars,
  type TimeBar as SharedTimeBar,
} from "@dtc/charts"
import { ChartNumbers } from "./chart-numbers"
import {
  busiestText,
  busyWeeksSpan,
  formatAverage,
  WEEKDAY_LONG,
  WEEKDAY_SHORT,
  causeLabels,
  inCauseOrder,
  formatPeriodEdge,
  hourLabels,
  peakHour,
  periodLabel,
  periodSpan,
  periodTick,
  rangeWording,
  type Operations,
  type PeriodUnit,
} from "../lib/operations-api"
import { useScopeWording } from "./operations-scope"

/** The table's first column heading for each kind of period (#267). */
export const PERIOD_HEADERS: Record<PeriodUnit, string> = {
  day: "Day",
  week: "ISO week",
  month: "Month",
}

/** One bar of a time chart, and its row in the numbers under it. */
type TimeBar = SharedTimeBar & { label: string }

/** A chart's frame: what it shows, for which period and Orders, and a headline. */
export function ChartSection({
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
  headline: ReactNode
  children: ReactNode
  className?: string
}>) {
  return (
    <Container
      role="region"
      aria-labelledby={id}
      className={clx("flex min-w-0 flex-col divide-y p-0", className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-6 py-4">
        <div className="flex min-w-0 flex-col gap-y-1">
          <Heading level="h3" id={id}>
            {title}
          </Heading>
          <Text
            size="small"
            leading="compact"
            className="max-w-prose text-ui-fg-subtle"
          >
            {description}
          </Text>
        </div>
        {headline}
      </div>
      {children}
    </Container>
  )
}

export function Headline({
  value,
  unit,
}: Readonly<{ value: string; unit: string }>) {
  return (
    <div className="flex items-baseline gap-x-1.5">
      <Text
        size="xlarge"
        leading="compact"
        weight="plus"
        className="tabular-nums"
      >
        {value}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {unit}
      </Text>
    </div>
  )
}

/** Orders placed in the last 24 hours and, among them, those now cancelled. */
export function PlacementsCard({ figures }: Readonly<{ figures: Operations }>) {
  const { placements } = figures
  const id = useId()
  const scope = useScopeWording()
  return (
    <Container
      role="region"
      aria-labelledby={id}
      className="flex min-w-0 flex-col divide-y p-0"
    >
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h3" id={id}>
          Orders placed
        </Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {scope.label}, cancellations included.
        </Text>
      </div>
      <div className="px-6 py-4">
        <Headline value={formatCount(placements.total)} unit="placed" />
      </div>
      {/* The one place the cancellations are counted, in the Unfulfilled
          chart's order and wording, so each number is found once. */}
      <dl className="flex flex-1 flex-col gap-y-2 px-6 py-4">
        <div className="flex items-baseline justify-between gap-x-3 pb-1">
          <dt>
            <Text size="small" leading="compact" weight="plus">
              Cancelled
            </Text>
          </dt>
          <dd>
            <Text
              size="small"
              leading="compact"
              weight="plus"
              className="tabular-nums"
            >
              {formatCount(placements.cancelled.total)}
            </Text>
          </dd>
        </div>
        {inCauseOrder(placements.cancelled.categories).map(
          ({ category, count }) => (
            <div
              key={category}
              className="flex items-baseline justify-between gap-x-3"
            >
              <dt>
                <Text
                  size="small"
                  leading="compact"
                  className="text-ui-fg-subtle"
                >
                  {causeLabels[category]}
                </Text>
              </dt>
              <dd>
                <Text
                  size="small"
                  leading="compact"
                  className={clx(
                    "tabular-nums",
                    count === 0 && "text-ui-fg-muted",
                  )}
                >
                  {formatCount(count)}
                </Text>
              </dd>
            </div>
          ),
        )}
      </dl>
    </Container>
  )
}

/**
 * Placements in each of the last 24 Copenhagen clock hours (#261). The
 * current hour is marked "so far", and the repeated hour on the night the
 * clocks go back carries its UTC offset.
 */
export function OrdersPerHourChart({
  figures,
  calculatedAt,
  className,
}: Readonly<{
  figures: Operations
  calculatedAt: string
  className?: string
}>) {
  const { orders_per_hour: perHour } = figures
  const labels = hourLabels(perHour.hours)
  const bars: TimeBar[] = perHour.hours.map((hour, index) => {
    const isRepeated = labels[index].includes(hour.utc_offset)
    return {
      key: hour.starts_at,
      tick: hour.local_time.slice(0, 2),
      notes: [
        ...(isRepeated ? [hour.utc_offset] : []),
        ...(hour.is_current ? ["so far"] : []),
      ],
      label: labels[index],
      count: hour.count,
      isPartial: hour.is_current,
      isAlwaysLabelled: isRepeated || hour.is_current,
    }
  })
  const from = formatPeriodEdge(perHour.period.starts_at)
  const peak = peakHour(perHour.hours)
  const scope = useScopeWording()
  return (
    <ChartSection
      id="operations-orders-per-hour"
      title="Orders per hour"
      description={`${scope.label}, each Copenhagen clock hour from ${perHour.hours[0].local_time}.`}
      headline={
        peak ? (
          <Headline
            value={formatCount(peak.count)}
            unit={`at peak, ${peak.label}`}
          />
        ) : (
          <Headline value="0" unit="placed" />
        )
      }
      className={className}
    >
      <TimeBars
        className="px-6 py-4"
        bars={bars}
        legend={
          <>
            <LegendKey mark="bar">Orders placed in the hour</LegendKey>
            <LegendKey mark="partial">Current hour, so far</LegendKey>
          </>
        }
      />
      <ChartNumbers
        caption={`Orders placed per Copenhagen clock hour ${scope.across}, from ${from} to ${calculatedAt}`}
        categoryHeader="Hour (Copenhagen time)"
        valueHeader="Orders placed"
        rows={bars}
        footer={[{ label: "Total", value: formatCount(perHour.total) }]}
      />
    </ChartSection>
  )
}

/**
 * Placements in each complete Copenhagen period of the chosen range (#261,
 * #267): days, ISO weeks or months, with the average per period
 * (ADR-0015) drawn as a dashed line and named on it.
 */
export function PlacementsPerDayChart({
  figures,
  className,
}: Readonly<{ figures: Operations; className?: string }>) {
  const { placements_per_day: perPeriod } = figures
  const { unit, periods } = perPeriod
  const wording = rangeWording(perPeriod.range)
  const average = perPeriod.average_per_period
  // One decimal, with a thousands separator over 1,000 (#268).
  const averageText = average.toLocaleString("en-GB", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
  const bars: TimeBar[] = periods.map((period) => ({
    key: period.starts_on,
    ...periodTick(period, unit, periods.length),
    label: periodLabel(period, unit),
    count: period.count,
  }))
  const first = periodSpan(periods[0], unit)
  const last = periodSpan(periods.at(-1)!, unit)
  const scope = useScopeWording()
  return (
    <ChartSection
      id="operations-placements-per-day"
      title={`Placements ${wording.per}`}
      description={
        unit === "week"
          ? `${scope.label}, each ISO week from Monday, Copenhagen time.`
          : `${scope.label}, each Copenhagen ${unit}.`
      }
      headline={
        <Headline value={averageText} unit={`${wording.each} on average`} />
      }
      className={className}
    >
      <TimeBars
        className="px-6 py-4"
        bars={bars}
        average={average}
        // 30 bars on a phone leave no room for counts; the table keeps them.
        narrowCounts={bars.length > 12 ? "none" : "non-zero"}
        legend={
          <>
            <LegendKey mark="bar">
              {unit === "day"
                ? "Orders placed on the day"
                : `Orders placed in the ${unit}`}
            </LegendKey>
            <LegendKey mark="line">
              {`Average ${averageText} ${wording.each}`}
            </LegendKey>
          </>
        }
      />
      <ChartNumbers
        caption={`Orders placed ${wording.perCopenhagen} ${scope.across}, ${first} to ${last}, with the ${wording.averageName}`}
        categoryHeader={PERIOD_HEADERS[unit]}
        valueHeader="Orders placed"
        rows={bars}
        footer={[
          { label: "Total", value: formatCount(perPeriod.total) },
          {
            label: `Average ${wording.each} (total ÷ ${periods.length})`,
            value: averageText,
          },
        ]}
      />
    </ChartSection>
  )
}

/** The clock hours as the heatmap's column headings, "00" to "23". */
const HOUR_COLUMNS = Array.from({ length: 24 }, (_, hour) =>
  String(hour).padStart(2, "0"),
)

/**
 * Busy hours (#269): the average Orders placed in each Copenhagen clock
 * hour of each weekday over the four complete ISO weeks before the current
 * one, as a 7 × 24 heatmap. Every cell carries its number and the busiest
 * is outlined and named in the headline; the table under it holds all 168
 * averages for screen readers.
 */
export function BusyHoursChart({
  figures,
  className,
}: Readonly<{ figures: Operations; className?: string }>) {
  const { busy_hours: busy } = figures
  const scope = useScopeWording()
  const weeks = busyWeeksSpan(busy.weeks)
  return (
    <ChartSection
      id="operations-busy-hours"
      title="Orders per weekday and hour"
      description={`${scope.label}, average Orders placed in each Copenhagen clock hour on a usual week, cancellations included.`}
      headline={
        <Text size="small" leading="compact" weight="plus">
          {busiestText(busy.busiest)}
        </Text>
      }
      className={className}
    >
      <HourHeatmap
        className="px-6 py-4"
        columns={HOUR_COLUMNS}
        rows={busy.days.map(({ weekday, hours }) => ({
          key: String(weekday),
          label: WEEKDAY_SHORT[weekday],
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
      <ChartNumbers
        caption={`Average Orders placed per weekday and Copenhagen clock hour ${scope.across}, over the 4 complete ISO weeks ${weeks}, ${formatCount(busy.total)} Orders placed in total`}
        categoryHeader="Weekday"
        valueHeader={busy.days[0].hours.map(({ local_time }) => local_time)}
        rows={busy.days.map(({ weekday, hours }) => ({
          key: String(weekday),
          label: WEEKDAY_LONG[weekday],
          values: hours.map(({ average }) => formatAverage(average)),
        }))}
      />
    </ChartSection>
  )
}
