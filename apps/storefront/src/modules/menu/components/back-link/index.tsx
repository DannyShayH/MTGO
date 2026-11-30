"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import type { MouseEvent, ReactNode } from "react"

import {
  previousEntryIs,
  type NavigationHistory,
} from "@lib/util/previous-entry"

/**
 * Back to the Restaurants. When the Customer came from that very list, this
 * goes back in history like the browser's own button: the list returns from
 * the router's memory at the same scroll position, with its photos already
 * loaded. Otherwise it is a client-side link, never a full page load.
 */
export default function BackLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: ReactNode
}) {
  const router = useRouter()
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window keeps its usual behaviour.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const { navigation } = window as { navigation?: NavigationHistory }
    if (!previousEntryIs(href, navigation, window.location.origin)) return
    event.preventDefault()
    router.back()
  }
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onClick}
      className={className}
      data-testid="menu-back-link"
    >
      {children}
    </Link>
  )
}
