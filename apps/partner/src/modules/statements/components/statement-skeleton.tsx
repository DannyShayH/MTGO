import { Container } from "@medusajs/ui"
import {
  SkeletonBlock,
  SkeletonStatus,
} from "@modules/common/components/skeleton-block"

const DAY_HEIGHTS = [
  40, 18, 26, 14, 28, 42, 52, 26, 16, 28, 24, 34, 38, 52, 28, 26, 34, 28, 34,
  34, 56, 30, 32, 14, 26, 20, 50, 56, 4, 4,
]

/**
 * A statement month's shape while it loads (#287): the month picker, the
 * month and its badges, the five totals, the day chart and the entries, so
 * the statement lands in place. With `header`, also the page's heading, for
 * the route's loading state before the page itself renders.
 */
export function StatementSkeleton({
  label,
  header = false,
}: Readonly<{ label: string; header?: boolean }>) {
  return (
    <SkeletonStatus label={label} className="flex flex-col gap-5">
      {header && (
        <div className="flex flex-col gap-2">
          <SkeletonBlock onPage className="h-7 w-40" />
          <SkeletonBlock onPage className="h-5 w-full max-w-lg" />
          <SkeletonBlock onPage className="h-4 w-full max-w-md" />
        </div>
      )}
      <Container className="rounded-card flex flex-wrap items-end gap-3 px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-1">
          <SkeletonBlock className="h-4 w-14" />
          <SkeletonBlock className="h-11 w-36" />
        </div>
        <SkeletonBlock className="h-11 w-24" />
      </Container>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <SkeletonBlock onPage className="h-6 w-36" />
          <SkeletonBlock onPage className="h-5 w-20 rounded-full" />
          <SkeletonBlock onPage className="h-5 w-24 rounded-full" />
        </div>
        <SkeletonBlock onPage className="h-4 w-28" />
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex justify-between">
          <SkeletonBlock onPage className="h-5 w-32" />
          <SkeletonBlock onPage className="h-4 w-24" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((total) => (
            <Container
              key={total}
              className="rounded-card flex flex-col gap-2 px-4 py-3"
            >
              <SkeletonBlock className="h-3 w-20" />
              <SkeletonBlock className="h-5 w-28" />
            </Container>
          ))}
        </div>
      </div>
      <Container className="rounded-card flex flex-col gap-3 px-4 py-4 sm:px-6">
        <SkeletonBlock className="h-5 w-36" />
        <SkeletonBlock className="h-4 w-full max-w-xl" />
        <div className="border-ui-border-base flex h-40 items-end gap-x-[1%] border-b">
          {DAY_HEIGHTS.map((height, day) => (
            <SkeletonBlock
              key={day}
              className="flex-1 rounded-b-none"
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
        <SkeletonBlock className="h-3 w-28" />
      </Container>
      <Container className="rounded-card flex flex-col p-0">
        <div className="flex justify-between px-4 py-4 sm:px-6">
          <SkeletonBlock className="h-5 w-28" />
          <SkeletonBlock className="h-4 w-24" />
        </div>
        <div className="divide-y border-t">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="flex gap-x-6 px-4 py-4 sm:px-6">
              <div className="flex w-40 flex-col gap-1.5">
                <SkeletonBlock className="h-3 w-24" />
                <SkeletonBlock className="h-3 w-36" />
              </div>
              <SkeletonBlock className="h-3 w-28" />
              <SkeletonBlock className="ml-auto h-3 w-20" />
            </div>
          ))}
        </div>
      </Container>
    </SkeletonStatus>
  )
}
