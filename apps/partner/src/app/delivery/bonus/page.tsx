import { Suspense } from "react"
import Link from "next/link"
import { notFound, unstable_rethrow } from "next/navigation"
import { ArrowLeftMini } from "@medusajs/icons"
import { DELIVERY_AGENT_TEXT, type Locale } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import {
  getAgentBonus,
  requireDeliveryAgent,
  signOutDeliveryAgent,
} from "@lib/data/delivery-agent"
import { BrandMark } from "@modules/common/components/brand-mark"
import { DeliveryHeader } from "@modules/delivery/delivery-header"
import { BonusMonthPanel } from "@modules/delivery/bonus-month-panel"
import { bonusMonths } from "@modules/delivery/bonus-months"
import { BonusSkeleton } from "@modules/delivery/bonus-skeleton"
import {
  CARD,
  FOCUS,
  PRESSABLE,
  type DeliveryCopy,
} from "@modules/delivery/copy"

/**
 * The agent's Bonus, one month at a time (#289): the current month by
 * default, `?month=` for another and `?sort=` for the deliveries' order, so
 * Back and a reload return to the same view. The header shows at once and
 * the months load once under a skeleton; stepping between months and
 * sorting then happen in the browser (`BonusMonthPanel`), with no wait.
 */
export default async function BonusPage() {
  const agent = await requireDeliveryAgent()
  const { locale } = await getMessages()
  const copy = DELIVERY_AGENT_TEXT[locale]
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <DeliveryHeader
        brand={<BrandMark name={copy.title} />}
        agentName={agent.agent.name}
        copy={copy}
        signOut={signOutDeliveryAgent}
        hasBonus
      />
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
      <Suspense fallback={<BonusSkeleton label={copy.bonusLoading} />}>
        <BonusMonth copy={copy} locale={locale} />
      </Suspense>
    </main>
  )
}

/** Every Bonus month of the agent, read once. */
async function BonusMonth({
  copy,
  locale,
}: {
  copy: DeliveryCopy
  locale: Locale
}) {
  const bonus = await getAgentBonus().catch((error) => {
    unstable_rethrow(error)
    return undefined
  })
  if (bonus === null) notFound()
  if (bonus === undefined)
    return (
      <p
        role="alert"
        className={`${CARD} text-mtogo-text-secondary p-4 text-base`}
      >
        {copy.bonusFailed}
      </p>
    )
  return (
    <BonusMonthPanel
      months={bonusMonths(bonus)}
      finalTotal={bonus.final_total}
      copy={copy}
      locale={locale}
    />
  )
}
