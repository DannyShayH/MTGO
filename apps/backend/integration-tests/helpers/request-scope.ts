import { AsyncLocalStorage } from "node:async_hooks"
import { subscribe } from "node:diagnostics_channel"
import type { IncomingMessage } from "node:http"

const HEADER = "x-test-request-scope"
const scope = new AsyncLocalStorage<string | undefined>()
let scopes = 0
let isSubscribed = false

/**
 * Tags the work of requests that carry this scope's header (#325), so a test
 * can tell a request's own database queries from background work on the
 * shared connection, such as scheduled jobs or subscribers of earlier
 * Orders. The in-process server announces each request on a diagnostics
 * channel just before handling it; the request's handling, and everything it
 * awaits, then runs in the scope its header names.
 */
export function requestScope() {
  if (!isSubscribed) {
    isSubscribed = true
    subscribe("http.server.request.start", (message) => {
      const { request } = message as { request: IncomingMessage }
      const header = request.headers[HEADER]
      scope.enterWith(typeof header === "string" ? header : undefined)
    })
  }
  const id = `scope-${++scopes}`
  return {
    headers: { [HEADER]: id },
    /** Whether the running code belongs to a request with these headers. */
    isActive: () => scope.getStore() === id,
  }
}
