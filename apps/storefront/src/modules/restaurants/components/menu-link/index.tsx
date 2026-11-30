"use client"

import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useRef, type ReactNode } from "react"

/**
 * The link from a homepage card to the Restaurant's menu. The menu page is
 * dynamic (ADR-0012), so Next does not prefetch it for every card in view:
 * that rendered one menu per Restaurant on the screen (#266). Instead it is
 * prefetched once the Customer shows intent (pointer over it, a touch
 * starting, keyboard focus), which for a dynamic page loads only up to its
 * loading skeleton. The click then shows the skeleton at once (#278).
 */
export default function MenuLink({
  href,
  className,
  children,
}: {
  /** Without the country code; it is added here. */
  href: string
  className?: string
  children: ReactNode
}) {
  const router = useRouter()
  const { countryCode } = useParams()
  const target = `/${countryCode}${href}`
  const prefetched = useRef(false)
  const prefetch = () => {
    if (prefetched.current) return
    prefetched.current = true
    router.prefetch(target)
  }
  return (
    <Link
      href={target}
      prefetch={false}
      onPointerEnter={prefetch}
      onTouchStart={prefetch}
      onFocus={prefetch}
      className={className}
      data-testid="restaurant-card-link"
    >
      {children}
    </Link>
  )
}
