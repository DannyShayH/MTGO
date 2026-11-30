import { Skeleton, clx } from "@medusajs/ui"
import type { CSSProperties, ReactNode } from "react"

/**
 * A grey block that pulses, still for those who ask for reduced motion.
 * `onPage` is for blocks on the page background rather than a card: one
 * shade darker, or they would not show.
 */
export function SkeletonBlock({
  className,
  style,
  onPage = false,
}: Readonly<{ className?: string; style?: CSSProperties; onPage?: boolean }>) {
  return (
    <Skeleton
      className={clx(
        "motion-reduce:animate-none",
        onPage && "bg-ui-border-base",
        className,
      )}
      style={style}
    />
  )
}

/**
 * A skeleton's one status line for screen readers, its blocks hidden from
 * them. Without a label the skeleton sits beside another that announces, so
 * a page that loads in parts is announced once.
 */
export function SkeletonStatus({
  label,
  className,
  children,
}: Readonly<{ label?: string; className?: string; children: ReactNode }>) {
  if (!label)
    return (
      <div aria-hidden="true" className={className}>
        {children}
      </div>
    )
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={className}>
        {children}
      </div>
    </div>
  )
}
