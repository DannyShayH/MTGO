import { unstable_rethrow } from "next/navigation.js"

/** The server recorded the action and redirected; the new page is on its way. */
export const NAVIGATING = { status: "navigating" } as const

/**
 * Awaits a Delivery agent server action (#270). A successful claim or
 * handover redirects on the server, so the destination renders once, in the
 * action's own answer; Next.js then rejects the caller's promise with the
 * redirect. That is `navigating`, and the control stays pending until the
 * new page shows; the agent actions signal no other navigation (`notFound`
 * and the like would count the same). Any other rejection is a lost answer:
 * `uncertain`, never a success or a refusal.
 */
export async function settleAction<T>(
  action: Promise<T>,
  uncertain: T,
): Promise<T | typeof NAVIGATING> {
  try {
    return await action
  } catch (error) {
    try {
      unstable_rethrow(error)
    } catch {
      return NAVIGATING
    }
    return uncertain
  }
}
