import { clx } from "@medusajs/ui"

/** One row of the heatmap: its label and a value for each column. */
export type HeatmapRow = {
  key: string
  label: string
  cells: { key: string; value: number; text: string }[]
}

/**
 * A cell's fill: the plain surface for zero, else the interactive colour
 * mixed in from 10% to 60% by value. Capped at 60% so the base text keeps
 * at least 4.5:1 contrast in both themes.
 */
const chooseFill = (value: number, max: number) =>
  value && max
    ? `color-mix(in srgb, var(--fg-interactive) ${Math.round(10 + (50 * value) / max)}%, var(--bg-base))`
    : "var(--bg-subtle)"

/**
 * A cell's number: muted for zero, else the base text colour. The fill stays
 * light enough for it in both themes, so neighbouring cells never flip
 * between dark and light text.
 */
const chooseTextColor = (value: number) =>
  value ? "var(--fg-base)" : "var(--fg-muted)"

/**
 * A grid of values by row and column (#269): Busy hours as weekdays by
 * clock hour. Every cell carries its number, so nothing relies on colour;
 * the colour only helps the eye find the busy hours. One cell, such as the
 * busiest hour, can be outlined.
 *
 * The picture is hidden from screen readers: a `ChartNumbers` table under it
 * carries the same numbers. The grid and colours are inline styles, since
 * the Admin's Tailwind build does not see class names written here.
 * `className` sets the padding around it.
 */
export function HourHeatmap({
  rows,
  columns,
  highlight,
  className,
}: Readonly<{
  rows: HeatmapRow[]
  /** The column headings, such as "00" to "23". */
  columns: string[]
  /** The cell to outline, by row and cell key. */
  highlight?: { row: string; cell: string } | null
  className?: string
}>) {
  const max = Math.max(
    0,
    ...rows.flatMap(({ cells }) => cells.map((c) => c.value)),
  )
  const grid = {
    display: "grid",
    gridTemplateColumns: `2.75rem repeat(${columns.length}, minmax(1.75rem, 1fr))`,
    gap: 2,
    minWidth: `calc(2.75rem + ${columns.length} * 1.875rem)`,
  } as const
  const label = {
    fontSize: 11,
    lineHeight: "1rem",
    color: "var(--fg-subtle)",
  } as const
  return (
    <div className={clx("overflow-x-auto", className)}>
      <div aria-hidden="true" style={grid}>
        <span />
        {columns.map((column) => (
          <span key={column} style={{ ...label, textAlign: "center" }}>
            {column}
          </span>
        ))}
        {rows.map((row) => (
          <div key={row.key} style={{ display: "contents" }}>
            <span
              style={{
                ...label,
                alignSelf: "center",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {row.label}
            </span>
            {row.cells.map((cell) => {
              const background = chooseFill(cell.value, max)
              const isHighlighted =
                highlight?.row === row.key && highlight.cell === cell.key
              return (
                <span
                  key={cell.key}
                  style={{
                    background,
                    borderRadius: 4,
                    minHeight: "1.75rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontVariantNumeric: "tabular-nums",
                    fontWeight: isHighlighted ? 600 : 400,
                    color: chooseTextColor(cell.value),
                    outline: isHighlighted
                      ? "2px solid var(--fg-base)"
                      : undefined,
                    outlineOffset: -2,
                  }}
                >
                  {cell.text}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
