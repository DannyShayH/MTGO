import { Skeleton } from "@medusajs/ui"
import { CARD } from "@modules/delivery/copy"

/** Column heights of the chart's placeholder: varied, so it reads as a chart. */
const COLUMNS = [40, 65, 30, 80, 55, 90]

/**
 * The Bonus page's month while it loads (#289): the year line, the chart,
 * the month step, the month's figure and three deliveries, at the heights
 * they take, so nothing jumps when the figures arrive. Announced once; the
 * blocks themselves are hidden from screen readers, and they do not pulse
 * with reduced motion.
 */
export function BonusSkeleton({ label }: { label: string }) {
  const block = "motion-reduce:animate-none"
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="flex flex-col gap-4">
        <Skeleton className={`h-5 w-56 ${block}`} />
        <div className={`${CARD} flex flex-col gap-3 p-4`}>
          <Skeleton className={`h-4 w-24 ${block}`} />
          <div className="flex h-28 items-end gap-2">
            {COLUMNS.map((height, index) => (
              <Skeleton
                key={index}
                className={`w-6 rounded-b-none ${block}`}
                style={{ height: `${height}%` }}
              />
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between">
          <Skeleton className={`size-11 rounded-full ${block}`} />
          <Skeleton className={`h-6 w-40 ${block}`} />
          <Skeleton className={`size-11 rounded-full ${block}`} />
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-4`}>
          <Skeleton className={`h-5 w-20 rounded-full ${block}`} />
          <Skeleton className={`h-9 w-44 ${block}`} />
          <Skeleton className={`h-4 w-full max-w-xs ${block}`} />
        </div>
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className={`rounded-card h-32 w-full ${block}`} />
        ))}
      </div>
    </div>
  )
}
