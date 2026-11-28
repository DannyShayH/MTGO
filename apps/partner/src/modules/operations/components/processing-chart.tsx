"use client"

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts"
import { LegendKey, PROCESSING_COLOR } from "@dtc/charts"

/** One period's point: its axis name, the note under it, and its minutes. */
export type ProcessingPoint = {
  key: string
  tick: string
  notes: string[]
  /** Whole minutes; null is a gap, never zero. */
  minutes: number | null
}

/** An axis label: the period's short name, and below it its note. */
function PeriodTick({
  x,
  y,
  payload,
  points,
}: Readonly<{
  x?: number
  y?: number
  payload?: { value: string }
  points: Map<string, ProcessingPoint>
}>) {
  const point = points.get(payload?.value ?? "")
  if (!point) return <g />
  return (
    <g transform={`translate(${x},${y})`}>
      <text dy={14} textAnchor="middle" fill="var(--fg-subtle)" fontSize={11}>
        {point.tick}
      </text>
      {point.notes.map((note) => (
        <text
          key={note}
          dy={27}
          textAnchor="middle"
          fill="var(--fg-muted)"
          fontSize={10}
        >
          {note}
        </text>
      ))}
    </g>
  )
}

/**
 * Order processing time in each period of the chosen range (#268), as one
 * line with round points on a minute scale, drawn as the Admin draws it. A
 * period without handovers is a gap. With more periods than fit (30 days
 * on a phone) only every few ticks are labelled, ending on the last. The
 * picture is hidden from screen readers: the table under it carries the
 * numbers.
 */
export function ProcessingChart({
  points,
  legend,
  minutesUnit,
}: Readonly<{
  points: ProcessingPoint[]
  legend: string
  /** "min", after each value on the minute axis. */
  minutesUnit: string
}>) {
  const byKey = new Map(points.map((point) => [point.key, point]))
  return (
    <div className="flex flex-col gap-y-3 px-4 py-4 sm:px-6">
      <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1">
        <LegendKey mark="processing">{legend}</LegendKey>
      </div>
      <div aria-hidden="true" style={{ height: 200 }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={points}
            margin={{ top: 12, right: 12, bottom: 0, left: -12 }}
            accessibilityLayer={false}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--border-base)"
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="key"
              // Ticks that would overlap (30 days, or 12 on a phone) are
              // dropped, ending on the last.
              interval="preserveEnd"
              minTickGap={12}
              tick={<PeriodTick points={byKey} />}
              tickLine={false}
              axisLine={{ stroke: "var(--border-base)" }}
              height={40}
              padding={{ left: 12, right: 12 }}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, (max: number) => Math.max(max, 10)]}
              tick={{ fill: "var(--fg-muted)", fontSize: 12 }}
              tickFormatter={(minutes: number) => `${minutes} ${minutesUnit}`}
              tickLine={false}
              axisLine={false}
              width={60}
            />
            <Line
              dataKey="minutes"
              stroke={PROCESSING_COLOR}
              strokeWidth={2}
              dot={{ r: 3.5, fill: PROCESSING_COLOR, strokeWidth: 0 }}
              isAnimationActive={false}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
