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

/**
 * A Customer's login with the demo password, linked to the Customer and
 * verified as if the Customer had followed the link; no email is sent.
 */
export async function ensureVerifiedCustomerLogin(
  container: MedusaContainer,
  customer: { id: string; email: string },
  password: string,
) {
  const auth = container.resolve(Modules.AUTH)
  const identity = await ensureDemoLogin(
    container,
    "customer-emailpass",
    customer.email,
    password,
  )
  if (identity.app_metadata?.customer_id !== customer.id)
    await auth.updateAuthIdentities({
      id: identity.id,
      app_metadata: { ...identity.app_metadata, customer_id: customer.id },
    })
  const [verified] = await auth.listAuthVerifications({
    auth_identity_id: identity.id,
    entity_id: customer.email,
    entity_type: "email",
  })
  if (!verified?.verified_at) {
    const request = await auth.requestAuthVerification({
      auth_identity_id: identity.id,
      entity_id: customer.email,
      entity_type: "email",
      code_provider: "token",
    })
    await auth.confirmAuthVerification({
      code: request.code!,
      code_provider: "token",
    })
  }
  return identity
}
