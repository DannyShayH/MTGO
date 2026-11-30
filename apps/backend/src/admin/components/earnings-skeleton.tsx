import { Container, clx } from "@medusajs/ui"
import { Block, SkeletonStatus } from "./skeleton-parts"

/** A month bar's height in the plot, oldest month first. */
const MONTH_HEIGHTS = [38, 46, 42, 55, 50, 61, 58, 66, 62, 72, 70, 34]

/** The monthly trend's shape: heading, twelve bars, labels and legend. */
export function TrendSkeleton({ label }: Readonly<{ label?: string }>) {
  return (
    <SkeletonStatus label={label} className="space-y-3 px-6 py-4">
      <div className="space-y-2">
        <Block className="h-5 w-36" />
        <Block className="h-3 w-[32rem] max-w-full" />
        <Block className="h-3 w-40" />
      </div>
      <div className="flex gap-2">
        <div className="flex h-44 w-12 shrink-0 flex-col items-end justify-between py-1">
          {[0, 1, 2].map((tick) => (
            <Block key={tick} className="h-2 w-8" />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="grid h-44 grid-cols-12 items-end gap-1 border-b border-ui-border-strong">
            {MONTH_HEIGHTS.map((height, index) => (
              <div key={index} className="flex h-full items-end justify-center">
                <Block
                  className="w-[60%] max-w-8 rounded-b-none"
                  style={{ height: `${height}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-12 gap-1">
            {MONTH_HEIGHTS.map((_, index) => (
              <div key={index} className="flex h-9 justify-center pt-1">
                <Block className="h-3 w-6" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-14 flex flex-wrap gap-x-4 gap-y-1">
        {["w-20", "w-24", "w-36", "w-32"].map((width) => (
          <Block key={width} className={clx("h-3", width)} />
        ))}
      </div>
      <Block className="h-3 w-44" />
    </SkeletonStatus>
  )
}

/** The selected month's shape: its five figures and the Restaurants table. */
export function MonthSkeleton({ label }: Readonly<{ label?: string }>) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-y-3">
      <Container className="min-h-36 space-y-4 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Block className="h-5 w-32" />
          <div className="flex gap-2">
            <Block className="h-5 w-20 rounded-full" />
            <Block className="h-5 w-20 rounded-full" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((fact) => (
            <div key={fact} className="space-y-2">
              <Block className="h-3 w-32 max-w-full" />
              {fact === 0 && <Block className="h-3 w-4" />}
              <Block className={fact === 0 ? "h-7 w-28" : "h-4 w-20"} />
            </div>
          ))}
        </div>
      </Container>
      <Container className="p-0 py-4">
        <div className="space-y-2 px-6 pb-3">
          <Block className="h-5 w-28" />
          <Block className="h-3 w-80 max-w-full" />
        </div>
        <div className="flex gap-2 px-6 pb-3">
          <Block className="h-7 w-7" />
          <Block className="h-7 w-48" />
          <Block className="h-7 w-7" />
        </div>
        <div className="divide-y border-t">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="flex items-center gap-x-6 px-6 py-3">
              <Block className="h-3 w-36 shrink-0" />
              <Block className="h-3 w-20" />
              <Block className="hidden h-3 w-20 sm:block" />
              <Block className="hidden h-3 w-20 md:block" />
              <Block className="hidden h-5 w-20 rounded-full lg:block" />
            </div>
          ))}
        </div>
      </Container>
    </SkeletonStatus>
  )
}

/**
 * The Earnings page's shape while the Feature flags load: the header card
 * with the month picker and the trend, then the month, so the page forms in
 * place instead of growing in three jumps (#287).
 */
export function EarningsSkeleton() {
  return (
    <SkeletonStatus
      label="Loading the earnings…"
      className="flex flex-col gap-y-3"
    >
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-end justify-between gap-4 px-6 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Block className="h-6 w-28" />
            <Block className="h-3 w-[32rem] max-w-full" />
            <Block className="h-3 w-[30rem] max-w-full" />
            <Block className="h-3 w-16" />
          </div>
          <div className="w-full space-y-1 sm:w-72">
            <Block className="h-3 w-12" />
            <Block className="h-8 w-full" />
          </div>
        </div>
        <TrendSkeleton />
      </Container>
      <MonthSkeleton />
    </SkeletonStatus>
  )
}
