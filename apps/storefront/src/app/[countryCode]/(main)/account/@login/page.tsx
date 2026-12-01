import { CUSTOMER_AUTH, resolveLocale } from "@dtc/i18n"
import { cookies, headers } from "next/headers"
import { Metadata } from "next"

import LoginTemplate from "@modules/account/templates/login-template"

async function signInLocale() {
  return resolveLocale({
    chosen: (await cookies()).get("_medusa_locale")?.value,
    acceptLanguage: (await headers()).get("accept-language") ?? undefined,
  })
}

/** The tab title in the page's own language (#285). */
export async function generateMetadata(): Promise<Metadata> {
  const text = CUSTOMER_AUTH[await signInLocale()]
  return { title: text.signIn, description: text.introduction }
}

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>
}) {
  const locale = await signInLocale()
  const { next } = await searchParams
  return <LoginTemplate initialLocale={locale} next={next} />
}
