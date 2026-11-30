import type { ConnectionEvent } from "../modules/orders/connection"

type Workspace = "delivery" | "orders"

/** Tab-local: another tab must still react to the same hint. */
export function createOwnProjection(now = Date.now) {
  const freshAt: Partial<Record<Workspace, number>> = {}
  const pending: Record<Workspace, Set<Promise<void>>> = {
    delivery: new Set(),
    orders: new Set(),
  }
  return {
    begin(workspace: Workspace) {
      delete freshAt[workspace]
      let resolve!: () => void
      const action = new Promise<void>((done) => {
        resolve = done
      })
      pending[workspace].add(action)
      return (isSuccess: boolean) => {
        if (isSuccess) freshAt[workspace] = now()
        else delete freshAt[workspace]
        pending[workspace].delete(action)
        resolve()
      }
    },
    async waitForActions(workspace: Workspace, signal?: AbortSignal) {
      while (pending[workspace].size && !signal?.aborted) {
        let onAbort: (() => void) | undefined
        const interrupted = new Promise<void>((resolve) => {
          onAbort = resolve
          signal?.addEventListener("abort", onAbort, { once: true })
        })
        await Promise.race([Promise.all([...pending[workspace]]), interrupted])
        if (onAbort) signal?.removeEventListener("abort", onAbort)
      }
    },
    skip(workspace: Workspace, event: ConnectionEvent) {
      const recorded = freshAt[workspace]
      return (
        event === "orders_hinted" &&
        pending[workspace].size === 0 &&
        recorded !== undefined &&
        now() >= recorded &&
        now() - recorded < 3000
      )
    },
  }
}

export const ownProjection = createOwnProjection()

/** Allows non-hint reloads to interrupt a hint waiting for an action. */
export function createProjectionReloadGate(workspace: Workspace) {
  let forced = false
  let controller = new AbortController()
  return {
    force() {
      forced = true
      controller.abort()
    },
    async shouldSkip(hint: boolean) {
      if (hint && !forced) {
        await ownProjection.waitForActions(workspace, controller.signal)
      }
      const skip =
        hint && !forced && ownProjection.skip(workspace, "orders_hinted")
      forced = false
      controller = new AbortController()
      return skip
    },
  }
}
