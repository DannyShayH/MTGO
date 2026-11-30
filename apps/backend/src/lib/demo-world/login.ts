import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

/**
 * A login for `email` on `provider` with the demo password: registered on
 * the first run, its password set again on a later one.
 */
export async function ensureDemoLogin(
  container: MedusaContainer,
  provider: string,
  email: string,
  password: string,
  body: Record<string, unknown> = {},
) {
  const auth = container.resolve(Modules.AUTH)
  const [existing] = await auth.listProviderIdentities(
    { provider, entity_id: email },
    { take: 1 },
  )
  if (existing) {
    const { success, error } = await auth.updateProvider(provider, {
      entity_id: email,
      password,
    })
    if (!success)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `login_password_not_set: ${error ?? "unknown reason"}`,
      )
    return auth.retrieveAuthIdentity(existing.auth_identity_id!)
  }
  const { authIdentity, error } = await auth.register(provider, {
    body: { email, password, ...body } as unknown as Record<string, string>,
  })
  if (!authIdentity)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `login_not_registered: ${error ?? "unknown reason"}`,
    )
  return authIdentity
}
