import { Skeleton, clx } from "@medusajs/ui"
import type { CSSProperties, ReactNode } from "react"

/** A grey block that pulses, still for those who ask for reduced motion. */
export function Block({
  className,
  style,
}: Readonly<{ className?: string; style?: CSSProperties }>) {
  return (
    <Skeleton
      className={clx("motion-reduce:animate-none", className)}
      style={style}
    />
  )
}

/** A card's head: a title and a line of description, as the real cards have. */
export function CardHead({ wide = false }: Readonly<{ wide?: boolean }>) {
  return (
    <div className="flex flex-col gap-y-2 px-6 py-4">
      <Block className="h-4 w-36" />
      <Block className={clx("h-3", wide ? "w-80 max-w-full" : "w-52")} />
    </div>
  )
}

/**
 * A skeleton's one status line for screen readers, its blocks hidden from
 * them. Without a label the part sits inside a skeleton that announces, so a
 * page that loads in parts is announced once per load.
 */
export function SkeletonStatus({
  label,
  className,
  children,
}: Readonly<{ label?: string; className?: string; children: ReactNode }>) {
  if (!label)
    return (
      <div aria-hidden className={className}>
        {children}
      </div>
    )
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  )
}
