import { createHash } from "node:crypto"
import { MedusaError } from "@medusajs/framework/utils"

export type PasswordPolicyError =
  "password_too_short" | "password_too_long" | "password_breached"

type Options = {
  request?: typeof fetch
  warn: (message: string) => void
}

/**
 * Return a refusal code for an invalid new password, or undefined if accepted.
 * Breach checks are skipped in tests and when disabled; an outage is logged and
 * fails open. Only a hash prefix is sent to the breach service.
 */
export async function checkPassword(
  password: string,
  options: Options,
): Promise<PasswordPolicyError | undefined> {
  const length = Array.from(password).length
  if (length < 8) return "password_too_short"
  if (length > 128) return "password_too_long"
  if (
    !options.request &&
    (process.env.NODE_ENV === "test" ||
      process.env.PWNED_PASSWORD_CHECK === "false")
  )
    return

  // The Pwned Passwords range API requires SHA-1; this is not password storage.
  // eslint-disable-next-line sonarjs/hashing
  const hash = createHash("sha1")
    .update(password, "utf8")
    .digest("hex")
    .toUpperCase()
  try {
    const response = await (options.request ?? fetch)(
      `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
      {
        headers: {
          "Add-Padding": "true",
          "User-Agent": "MTOGO-password-check",
        },
        signal: AbortSignal.timeout(2000),
      },
    )
    if (!response.ok)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Pwned Passwords request failed",
      )
    const body = await response.text()
    if (
      body.split(/\r?\n/).some((line) => {
        const [suffix, count] = line.split(":")
        return suffix === hash.slice(5) && Number(count) > 0
      })
    )
      return "password_breached"
  } catch {
    options.warn("Pwned Passwords check unavailable; accepting password")
  }
}
