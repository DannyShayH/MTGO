import Link from "next/link"
import { ArrowLeftMini } from "@medusajs/icons"
import { DELIVERY_AGENT_TEXT } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import { BonusSkeleton } from "@modules/delivery/bonus-skeleton"
import { FOCUS, PRESSABLE } from "@modules/delivery/copy"

/**
 * The Bonus page on first load (#289): the back link and the title at once,
 * in the page's column and places, and the month's shape under them. The
 * workspace header needs the signed-in agent, so it arrives with the page.
 */
export default async function BonusLoading() {
  const { locale } = await getMessages()
  const copy = DELIVERY_AGENT_TEXT[locale]
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div aria-hidden="true" className="h-11" />
      <Link
        prefetch={false}
        href="/delivery"
        className={`text-mtogo-text-link -ml-1 flex min-h-11 items-center gap-1 self-start rounded-md px-1 text-sm font-medium ${FOCUS} ${PRESSABLE}`}
      >
        <ArrowLeftMini aria-hidden />
        {copy.back}
      </Link>
      <h1 className="text-mtogo-text-primary text-2xl font-semibold leading-tight tracking-tight">
        {copy.bonus}
      </h1>
      <BonusSkeleton label={copy.bonusLoading} />
    </main>
  )
}
