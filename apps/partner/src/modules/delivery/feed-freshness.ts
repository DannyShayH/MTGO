import type { ConnectionEvent } from "../orders/connection"

/**
 * How long after the workspace mounts its server-rendered projection counts
 * as fresh. The feed's first `ready` usually lands well inside this.
 */
export const FRESH_AFTER_MOUNT_MS = 2000

/**
 * Whether the delivery feed may skip the reread that an event asks for
 * (#270). Only the feed's first `ready`, arriving right after a newly
 * rendered page mounted, is skipped: the server has just rendered the same
 * projection, so a check and `router.refresh()` would render `/delivery` a
 * second time. A change in that short gap is at most one reconcile late,
 * never lost. A view restored from the router cache (Back, Forward) is not
 * new and always rereads, as do hints, focus, reconciles and any later
 * `ready` (a reconnect).
 */
export function shouldSkipReload({
  event,
  isNewRender,
  mountedAt,
  now,
  hasReread,
}: {
  event: ConnectionEvent
  /** This mount shows a server render the tab has not shown before. */
  isNewRender: boolean
  mountedAt: number
  now: number
  /** The feed already reread once since it mounted. */
  hasReread: boolean
}) {
  return (
    event === "stream_ready" &&
    isNewRender &&
    !hasReread &&
    now - mountedAt < FRESH_AFTER_MOUNT_MS
  )
}

const shownRenders = new Set<string>()

/**
 * Records that this tab shows the server render `renderId` and says whether
 * it is the first time. A view restored from the router cache carries an id
 * already shown, so no clock is compared between server and phone.
 */
export function isFirstShowing(renderId: string) {
  if (shownRenders.has(renderId)) return false
  shownRenders.add(renderId)
  return true
}
