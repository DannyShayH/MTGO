import type { AuthLoginResponse } from "@medusajs/js-sdk"

export type LoginStep =
  | { step: "sign_in"; token: string }
  /** The token only allows asking for a verification email. */
  | { step: "verify_email"; token: string }
  | { step: "unsupported" }

/** What a login answer asks for next. */
export function loginStepOf(result: AuthLoginResponse): LoginStep {
  if (typeof result === "string") return { step: "sign_in", token: result }
  // A `location` is returned by third-party auth providers, which this flow
  // doesn't support.
  if ("location" in result) return { step: "unsupported" }
  if ("verification_required" in result && result.verification_required)
    return { step: "verify_email", token: result.token }
  return { step: "unsupported" }
}

/**
 * One leading slash and no second one before the query. Browsers read a
 * backslash as a slash and drop tabs and line breaks, so "/\evil.test" would
 * leave the site as "//evil.test" does; a real path holds none of them.
 */
const PATH_ON_THIS_SITE = /^(?![^?#]*\/\/)\/[^\\\t\r\n]*$/

/** The path to continue to after signing in, or undefined for another site. */
export const safeReturnPath = (next: string | undefined) =>
  next && PATH_ON_THIS_SITE.test(next) ? next : undefined
