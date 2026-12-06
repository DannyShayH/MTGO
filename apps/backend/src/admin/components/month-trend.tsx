import { Clock, ExclamationCircle } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import { useRef, type KeyboardEvent, type ReactNode } from "react"

/** One coloured part of a month's column, signed: a negative one is drawn below zero. */
export type TrendSegment = { fill: string; amount: number }

/** A month's column: its segments and how it is marked. */
export type TrendColumn = {
  month: string
  segments: TrendSegment[]
  /** Still open: drawn lighter, with a clock under it. */
  isProvisional: boolean
  /** Needs a second look: dashed outline and a warning mark under it. */
  isFlagged: boolean
  /** The column in words, for screen readers. */
  description: string
}

/** A clean axis top: 1, 1.5, 2, 2.5 or 5 times a power of ten, at or above `value`. */
export const niceCeiling = (value: number) => {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 1.5, 2, 2.5, 5, 10].find(
    (factor) => value <= factor * power,
  )!
  return step * power
}

const WHOLE_DKK = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 })
const SHORT_MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  timeZone: "UTC",
})
const shortMonth = (month: string) => {
  const [year, number] = month.split("-").map(Number)
  return SHORT_MONTH.format(new Date(Date.UTC(year, number - 1, 1)))
}

/**
 * Stacks a column's signed segments from zero: positive ones upwards,
 * negative ones downwards, each starting where the previous one in its
 * direction ended.
 */
export function stackSegments(parts: TrendSegment[]) {
  let up = 0
  let down = 0
  const segments = parts.flatMap(({ fill, amount }) => {
    if (amount === 0) return []
    if (amount > 0) {
      up += amount
      return [{ fill, from: up - amount, size: amount }]
    }
    down -= amount
    return [{ fill, from: -down, size: -amount }]
  })
  return { up, down, segments }
}

/**
 * A monthly trend (#256, shared with Agent bonuses in #289): one column per
 * month, oldest on the left, each a button that selects its month. One Tab
 * stop; Arrow keys, Home and End move between months and select. Nothing
 * animates: selecting a month is frequent, and keyboard-driven too.
 */
export function MonthTrend({
  columns,
  selected,
  onSelect,
  label,
  legend,
}: Readonly<{
  /** Newest first, as the APIs list months. */
  columns: TrendColumn[]
  selected: string | null
  onSelect: (month: string) => void
  /** The figure's accessible name. */
  label: string
  /** Legend entries after the provisional and flagged marks' own. */
  legend: ReactNode
}>) {
  const ordered = [...columns].reverse()
  // Geometry only: every column matches its signed segments.
  const bars = ordered.map((column) => stackSegments(column.segments))
  const top = niceCeiling(Math.max(...bars.map(({ up }) => up), 0))
  const deepest = Math.max(...bars.map(({ down }) => down), 0)
  const bottom = deepest > 0 ? niceCeiling(deepest) : 0
  const range = top + bottom
  /** Distance from the plot's bottom edge, as a percentage. */
  const at = (amount: number) => `${((amount + bottom) / range) * 100}%`
  const span = (amount: number) => `${(amount / range) * 100}%`
  const ticks = [top, top / 2, 0, ...(bottom ? [-bottom] : [])]
  const grid = {
    // Capped, so a few months do not stretch across the whole plot.
    gridTemplateColumns: `repeat(${ordered.length}, minmax(0, 5rem))`,
  }
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = Math.max(
    0,
    ordered.findIndex(({ month }) => month === selected),
  )
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = ordered.length - 1
    const next = {
      ArrowLeft: Math.max(0, selectedIndex - 1),
      ArrowRight: Math.min(last, selectedIndex + 1),
      Home: 0,
      End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onSelect(ordered[next].month)
    buttons.current[next]?.focus()
  }
  return (
    <figure aria-label={label} className="space-y-2">
      {/* The axis unit, over its figures; half a line clear of the top one. */}
      <div
        aria-hidden="true"
        className="txt-compact-xsmall text-ui-fg-muted w-12 pb-1 text-right"
      >
        DKK
      </div>
      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="txt-compact-xsmall text-ui-fg-muted relative h-44 w-12 shrink-0 text-right tabular-nums"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 translate-y-1/2"
              style={{ bottom: at(tick) }}
            >
              {WHOLE_DKK.format(tick).replace(/^-/, "−")}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-44">
            {ticks.map((tick) => (
              <div
                key={tick}
                aria-hidden="true"
                className={clx(
                  "pointer-events-none absolute inset-x-0 border-t",
                  tick === 0
                    ? "border-ui-border-strong"
                    : "border-ui-border-base",
                )}
                style={{ bottom: at(tick) }}
              />
            ))}
            <div
              role="radiogroup"
              aria-label="Month"
              className="relative grid h-full gap-1"
              style={grid}
            >
              {ordered.map((column, index) => {
                const isSelected = column.month === selected
                return (
                  <div key={column.month} className="flex h-full">
                    <button
                      ref={(element) => {
                        buttons.current[index] = element
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={index === selectedIndex ? 0 : -1}
                      aria-label={column.description}
                      onClick={() => onSelect(column.month)}
                      onKeyDown={onKeyDown}
                      className={clx(
                        "focus-visible:shadow-borders-focus flex h-full w-full justify-center rounded-md outline-none",
                        // Touch screens would leave a tapped column looking hovered.
                        "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-ui-bg-base-hover",
                        isSelected && "bg-ui-bg-highlight",
                        column.isFlagged &&
                          "border-ui-border-strong border border-dashed",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={clx(
                          "relative h-full w-[60%] max-w-8",
                          column.isProvisional && "opacity-50",
                        )}
                      >
                        {bars[index].segments.map((segment) => (
                          <span
                            key={segment.fill}
                            className={clx(segment.fill, "absolute inset-x-0")}
                            style={{
                              bottom: at(segment.from),
                              height: span(segment.size),
                            }}
                          />
                        ))}
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
          <div
            aria-hidden="true"
            className="txt-compact-xsmall mt-1 grid gap-1 tabular-nums"
            style={grid}
          >
            {ordered.map((column) => (
              <span
                key={column.month}
                className={clx(
                  "flex flex-col items-center gap-0.5",
                  column.month === selected
                    ? "text-ui-fg-base font-medium"
                    : "text-ui-fg-muted",
                )}
              >
                <span>{shortMonth(column.month)}</span>
                <span className="flex h-4 items-center">
                  {column.isFlagged ? (
                    <ExclamationCircle className="text-ui-fg-subtle size-4" />
                  ) : (
                    column.isProvisional && (
                      <Clock className="text-ui-fg-subtle size-4" />
                    )
                  )}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="txt-compact-xsmall text-ui-fg-subtle ml-14 flex flex-wrap gap-x-4 gap-y-1"
      >
        {legend}
      </div>
    </figure>
  )
}

/** A legend entry: a swatch in the series' fill and its name. */
export function LegendSwatch({
  fill,
  children,
}: Readonly<{ fill: string; children: ReactNode }>) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={clx(fill, "size-2 rounded-sm")} />
      {children}
    </span>
  )
}

/** A legend entry for the marks under the columns. */
export function LegendMark({
  mark,
  children,
}: Readonly<{ mark: "provisional" | "flagged"; children: ReactNode }>) {
  const Icon = mark === "provisional" ? Clock : ExclamationCircle
  return (
    <span className="flex items-center gap-1.5">
      <Icon className="size-4" />
      {children}
    </span>
  )
}
