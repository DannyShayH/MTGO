import type { CSSProperties } from "react"
import { Container, clx } from "@medusajs/ui"
import {
  SkeletonBlock,
  SkeletonStatus,
} from "@modules/common/components/skeleton-block"

/** What a card's body looks like in grey. */
type CardShape =
  | { kind: "bars"; widths: number[] }
  | { kind: "columns"; heights: number[] }
  | { kind: "rows"; count: number }
  | { kind: "grid" }

/**
 * Each real card's height in pixels, measured on a 375 px phone and a
 * 1280 px screen with demo data (#287), so the figures land in place.
 */
const CARD_HEIGHTS = {
  openOrders: { phone: 419, wide: 419 },
  ordersPerHour: { phone: 439, wide: 439 },
  placements: { phone: 323, wide: 323 },
  processingTime: { phone: 228, wide: 249 },
  unfulfilled: { phone: 638, wide: 584 },
  placementsPerPeriod: { phone: 439, wide: 439 },
  processingPerPeriod: { phone: 504, wide: 484 },
  busyHours: { phone: 525, wide: 442 },
} as const

type CardHeight = (typeof CARD_HEIGHTS)[keyof typeof CARD_HEIGHTS]

const HOUR_HEIGHTS = [
  10, 6, 4, 4, 8, 14, 22, 30, 26, 18, 24, 40, 62, 48, 30, 26, 34, 58, 72, 54,
  36, 24, 16, 12,
]
const DAY_HEIGHTS = [44, 58, 40, 76, 30, 36, 52]
/** Processing times sit higher and vary less than placements. */
const PROCESSING_HEIGHTS = DAY_HEIGHTS.map((height) => height / 2 + 20)

function CardBody({ shape }: Readonly<{ shape: CardShape }>) {
  switch (shape.kind) {
    case "bars":
      return (
        <div className="flex flex-col gap-y-4">
          {shape.widths.map((width, row) => (
            <div key={row} className="flex flex-col gap-y-1.5">
              <SkeletonBlock className="h-3 w-32" />
              <SkeletonBlock className="h-2.5" style={{ width: `${width}%` }} />
            </div>
          ))}
        </div>
      )
    case "columns":
      return (
        <div className="flex flex-col gap-y-3">
          <SkeletonBlock className="h-3 w-48" />
          <div className="border-ui-border-base flex h-56 items-end gap-x-[2%] border-b">
            {shape.heights.map((height, column) => (
              <SkeletonBlock
                key={column}
                className="flex-1 rounded-b-none"
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        </div>
      )
    case "rows":
      return (
        <div className="flex flex-col gap-y-3">
          {Array.from({ length: shape.count }, (_, row) => (
            <div key={row} className="flex justify-between gap-x-3">
              <SkeletonBlock className="h-3 w-40" />
              <SkeletonBlock className="h-3 w-4" />
            </div>
          ))}
        </div>
      )
    case "grid":
      // One block per weekday, not one per hour: a block costs a render,
      // and the skeleton must show at once.
      return (
        <div className="flex flex-col gap-1">
          <SkeletonBlock className="ml-10 h-3 w-[calc(100%-2.5rem)]" />
          {Array.from({ length: 7 }, (_, day) => (
            <div key={day} className="flex gap-2">
              <SkeletonBlock className="h-5 w-8 shrink-0" />
              <SkeletonBlock className="h-5 flex-1" />
            </div>
          ))}
        </div>
      )
  }
}

/** A card: title, description, an optional headline figure, its body. */
function CardSkeleton({
  shape,
  height,
  headline = true,
  className,
}: Readonly<{
  shape: CardShape
  height: CardHeight
  headline?: boolean
  className?: string
}>) {
  // The cards change layout at `lg`, so the height follows it there.
  const heights = {
    "--card-phone": `${height.phone}px`,
    "--card-wide": `${height.wide}px`,
  } as CSSProperties
  return (
    <Container
      className={clx(
        "rounded-card flex min-h-[var(--card-phone)] min-w-0 flex-col divide-y p-0 lg:min-h-[var(--card-wide)]",
        className,
      )}
      style={heights}
    >
      <div className="flex flex-col gap-y-3 px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-y-2">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-4 w-72 max-w-full" />
        </div>
        {headline && <SkeletonBlock className="h-8 w-24" />}
      </div>
      <div className="flex-1 px-4 py-4 sm:px-6">
        <CardBody shape={shape} />
      </div>
    </Container>
  )
}

function SectionHeadSkeleton() {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <SkeletonBlock onPage className="h-6 w-28" />
      <SkeletonBlock onPage className="h-4 w-40" />
    </div>
  )
}

/** Now and the last 24 hours: they do not change with the range. */
function CurrentSectionShapes() {
  return (
    <>
      <section className="flex flex-col gap-3">
        <SectionHeadSkeleton />
        <CardSkeleton
          height={CARD_HEIGHTS.openOrders}
          shape={{ kind: "bars", widths: [4, 70, 4, 4, 70] }}
        />
      </section>
      <section className="flex flex-col gap-3">
        <SectionHeadSkeleton />
        <CardSkeleton
          height={CARD_HEIGHTS.ordersPerHour}
          shape={{ kind: "columns", heights: HOUR_HEIGHTS }}
        />
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-3">
            <CardSkeleton
              height={CARD_HEIGHTS.placements}
              shape={{ kind: "rows", count: 6 }}
            />
            <CardSkeleton
              height={CARD_HEIGHTS.processingTime}
              className="flex-1"
              shape={{ kind: "rows", count: 2 }}
            />
          </div>
          <CardSkeleton
            height={CARD_HEIGHTS.unfulfilled}
            className="lg:col-span-2"
            shape={{ kind: "bars", widths: [4, 4, 4, 4, 4, 4] }}
          />
        </div>
      </section>
    </>
  )
}

/** The two cards that follow the range: placements and processing time. */
function RangeCardShapes() {
  return (
    <>
      <CardSkeleton
        height={CARD_HEIGHTS.placementsPerPeriod}
        shape={{ kind: "columns", heights: DAY_HEIGHTS }}
      />
      <CardSkeleton
        height={CARD_HEIGHTS.processingPerPeriod}
        shape={{ kind: "columns", heights: PROCESSING_HEIGHTS }}
      />
    </>
  )
}

/**
 * The range section's cards while another range is calculated (#287). The
 * section heading and its range select stay as they are above them.
 */
export function RangeCardsSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-3">
      <RangeCardShapes />
    </SkeletonStatus>
  )
}

/**
 * The Operations page below its header while the figures are calculated
 * (#287): the same sections and cards in grey, announced once, so the
 * figures land in place instead of pushing the page.
 */
export function OperationsSkeleton({ label }: Readonly<{ label: string }>) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-8">
      <CurrentSectionShapes />
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <SectionHeadSkeleton />
          <SkeletonBlock onPage className="h-11 w-40" />
        </div>
        <RangeCardShapes />
      </section>
      <section className="flex flex-col gap-3">
        <SectionHeadSkeleton />
        <CardSkeleton
          height={CARD_HEIGHTS.busyHours}
          headline={false}
          shape={{ kind: "grid" }}
        />
      </section>
    </SkeletonStatus>
  )
}
