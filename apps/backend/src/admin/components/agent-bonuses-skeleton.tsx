import { Container } from "@medusajs/ui"
import { TrendSkeleton } from "./earnings-skeleton"
import { Block, SkeletonStatus } from "./skeleton-parts"

/** The months table's shape: toolbar, header and a few rows. */
export function MonthsTableSkeleton({ label }: Readonly<{ label?: string }>) {
  return (
    <SkeletonStatus label={label} className="py-4">
      <div className="flex gap-2 px-6 pb-3">
        <Block className="h-7 w-7" />
        <Block className="h-7 w-7" />
      </div>
      <div className="divide-y border-t">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-x-6 px-6 py-3">
            <Block className="h-3 w-28 shrink-0" />
            <Block className="h-5 w-24 rounded-full" />
            <Block className="hidden h-3 w-32 sm:block" />
            <Block className="ml-auto h-3 w-20" />
            <Block className="hidden h-3 w-20 md:block" />
          </div>
        ))}
      </div>
    </SkeletonStatus>
  )
}

/** The points bars and the agents table, as blocks. */
function AgentsSkeletonParts() {
  return (
    <>
      <div className="space-y-2 px-6 py-4">
        {[80, 55, 30].map((width) => (
          <div key={width} className="flex items-center gap-3">
            <Block className="h-3 w-32 shrink-0" />
            <Block className="h-4" style={{ width: `${width}%` }} />
          </div>
        ))}
      </div>
      <div className="py-4">
        <div className="flex gap-2 px-6 pb-3">
          <Block className="h-7 w-7" />
          <Block className="h-7 w-48" />
          <Block className="h-7 w-7" />
        </div>
        <div className="divide-y border-t">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex items-center gap-x-6 px-6 py-3">
              <Block className="h-3 w-36 shrink-0" />
              <Block className="ml-auto h-3 w-10" />
              <Block className="h-3 w-14" />
              <Block className="h-3 w-20" />
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

/**
 * The month's agents while they load (#289): the month's own figures come
 * from the months already read, so only this part waits, and the month step
 * above it stays where it is.
 */
export function AgentsSkeleton({ label }: Readonly<{ label?: string }>) {
  return (
    <SkeletonStatus label={label} className="divide-y">
      <AgentsSkeletonParts />
    </SkeletonStatus>
  )
}

/**
 * The selected month's shape (#289): its heading with the month step, the
 * two headline figures, the Funding and Sharing lists, the points bars and
 * the agents table.
 */
export function BonusMonthSkeleton({ label }: Readonly<{ label?: string }>) {
  return (
    <SkeletonStatus label={label}>
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-2">
            <Block className="h-8 w-8" />
            <Block className="h-8 w-8" />
            <Block className="ml-1 h-6 w-36" />
          </div>
          <Block className="h-5 w-24 rounded-full" />
        </div>
        <div className="space-y-4 px-6 py-4">
          <Block className="h-3 w-[36rem] max-w-full" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[0, 1].map((figure) => (
              <div key={figure} className="space-y-2">
                <Block className="h-3 w-24" />
                <Block className="h-7 w-36" />
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 px-6 py-4 md:grid-cols-2">
          {[5, 4].map((rows, group) => (
            <div key={group} className="space-y-2">
              <Block className="h-4 w-20" />
              {Array.from({ length: rows }, (_, row) => (
                <div key={row} className="flex justify-between gap-4">
                  <Block className="h-3 w-32" />
                  <Block className="h-3 w-20" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <AgentsSkeletonParts />
      </Container>
    </SkeletonStatus>
  )
}

/**
 * The Agent bonuses page's shape while the Feature flags load: the header
 * card with the trend and the months table, then the month, so the page
 * forms in place instead of growing in jumps (#289).
 */
export function AgentBonusesSkeleton() {
  return (
    <SkeletonStatus
      label="Loading Agent bonuses…"
      className="flex flex-col gap-y-3"
    >
      <Container className="divide-y p-0">
        <div className="space-y-2 px-6 py-4">
          <Block className="h-6 w-36" />
          <Block className="h-3 w-[32rem] max-w-full" />
          <Block className="h-3 w-[28rem] max-w-full" />
        </div>
        <TrendSkeleton />
        <MonthsTableSkeleton />
      </Container>
      <BonusMonthSkeleton />
    </SkeletonStatus>
  )
}
