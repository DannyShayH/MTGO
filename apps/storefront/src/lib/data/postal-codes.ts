"use server"

import { FetchError } from "@medusajs/js-sdk"
import { sdk } from "@lib/config"
import { logUpstreamFailure } from "@lib/logger"
import type { RegisteredPostalCode } from "@lib/util/location-choices"

/**
 * The town of a Danish postcode from the register ("1362" is "København K"),
 * or null when the code is unknown or the lookup fails. The register changes
 * rarely, so the answer may be cached for a day.
 */
export async function townOfPostalCode(
  postalCode: string,
): Promise<string | null> {
  const code = postalCode.trim()
  if (!/^\d{4}$/.test(code)) return null
  try {
    const { postal_codes } = await sdk.client.fetch<{
      postal_codes: RegisteredPostalCode[]
    }>("/store/postal-codes", {
      method: "GET",
      query: { q: code },
      next: { revalidate: 86400 },
    })
    return postal_codes.find((row) => row.postal_code === code)?.name ?? null
  } catch (error) {
    logUpstreamFailure({
      status: error instanceof FetchError ? error.status : undefined,
    })
    return null
  }
}
