import Link from "next/link"
import { notFound, unstable_rethrow } from "next/navigation"
import { ArrowLeftMini, ChevronDownMini } from "@medusajs/icons"
import {
  DELIVERY_AGENT_TEXT,
  formatBonusPoints,
  formatExactDkk,
  formatText,
} from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import {
  getAgentBonus,
  requireDeliveryAgent,
  signOutDeliveryAgent,
} from "@lib/data/delivery-agent"
import { BrandMark } from "@modules/common/components/brand-mark"
import { DeliveryHeader } from "@modules/delivery/delivery-header"
import { BonusDeliveries } from "@modules/delivery/bonus-deliveries"
import { CARD, PRESSABLE } from "@modules/delivery/copy"
import { dateTimeFormatter, monthFormatter } from "@modules/delivery/format"

export default async function BonusPage() {
  const agent = await requireDeliveryAgent()
  const { locale } = await getMessages()
  const copy = DELIVERY_AGENT_TEXT[locale]
  const bonus = await getAgentBonus().catch((error) => {
    unstable_rethrow(error)
    return undefined
  })
  if (bonus === null) notFound()
  const date = dateTimeFormatter(locale)
  const monthName = monthFormatter(locale)
  const dkk = (amount: string) => formatExactDkk(amount, locale)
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
        className={`text-mtogo-text-link focus-visible:ring-mtogo-focus-ring -ml-1 flex min-h-11 items-center gap-1 self-start rounded-md px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 ${PRESSABLE}`}
      >
        <ArrowLeftMini aria-hidden />
        {copy.back}
      </Link>
      <h1 className="text-mtogo-text-primary text-2xl font-semibold leading-tight tracking-tight">
        {copy.bonus}
      </h1>
      {bonus === undefined ? (
        <p
          role="alert"
          className={`${CARD} text-mtogo-text-secondary p-4 text-base`}
        >
          {copy.bonusFailed}
        </p>
      ) : (
        <>
          {/* Provisional and final figures side by side, never added together. */}
          <dl className={`${CARD} grid gap-4 break-words p-4 sm:grid-cols-2`}>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-mtogo-text-secondary text-sm">
                {copy.bonusSoFar}
              </dt>
              {bonus.estimate ? (
                <>
                  <dd className="text-mtogo-text-primary text-xl font-semibold tabular-nums">
                    {formatText(copy.bonusApproximate, {
                      amount: dkk(bonus.estimate.amount),
                    })}
                  </dd>
                  <dd className="text-mtogo-text-secondary text-sm">
                    {formatText(copy.bonusDeliveryCount, {
                      count: bonus.estimate.delivery_count,
                    })}
                  </dd>
                </>
              ) : (
                <dd className="text-mtogo-text-primary font-semibold">
                  {bonus.pool === "none"
                    ? copy.bonusNoPool
                    : copy.bonusNoPoints}
                </dd>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-mtogo-text-secondary text-sm">
                {copy.bonusYearTotal} · {bonus.final_total.year}
              </dt>
              <dd className="text-mtogo-text-primary text-xl font-semibold tabular-nums">
                {dkk(bonus.final_total.amount)}
              </dd>
            </div>
          </dl>
          <p className="text-mtogo-text-secondary text-sm">
            {copy.bonusOnTopOfSalary}
          </p>

          <section className="flex flex-col gap-3">
            <header className="flex flex-col gap-0.5">
              <h2 className="text-mtogo-text-primary text-lg font-semibold">
                {monthName(bonus.month)}
              </h2>
              <p className="text-mtogo-text-secondary text-sm tabular-nums">
                {copy.bonusProvisional} · {copy.bonusCalculated}:{" "}
                {date(bonus.calculated_at)}
              </p>
            </header>
            {bonus.deliveries.length === 0 ? (
              <p className={`${CARD} text-mtogo-text-secondary p-4 text-base`}>
                {copy.bonusEmpty}
              </p>
            ) : (
              <BonusDeliveries
                deliveries={bonus.deliveries}
                isFinal={false}
                heading="h3"
                copy={copy}
                locale={locale}
              />
            )}
          </section>

          {bonus.finalized.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-mtogo-text-primary text-lg font-semibold">
                {copy.bonusFinalMonths}
              </h2>
              {bonus.finalized.map((month) => (
                <article
                  key={month.month}
                  className={`${CARD} flex flex-col gap-2 break-words p-4`}
                >
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h3 className="text-mtogo-text-primary text-base font-semibold">
                      {monthName(month.month)}
                    </h3>
                    <span className="bg-mtogo-surface-selected text-mtogo-text-primary rounded-full px-2.5 py-0.5 text-xs font-medium">
                      {copy.bonusFinal}
                    </span>
                  </header>
                  <p className="text-mtogo-text-primary text-xl font-semibold tabular-nums">
                    {month.pool === "none"
                      ? copy.bonusFinalNoPool
                      : formatText(copy.bonusAward, {
                          amount: dkk(month.award.amount),
                        })}
                  </p>
                  {month.pool === "none" && (
                    <p className="text-mtogo-text-secondary text-sm">
                      {copy.bonusFinalNoPoolReason}
                    </p>
                  )}
                  <p className="text-mtogo-text-secondary text-sm tabular-nums">
                    {formatBonusPoints(month.award.points, locale)}{" "}
                    {copy.bonusPoints} ·{" "}
                    {formatText(copy.bonusDeliveryCount, {
                      count: month.award.delivery_count,
                    })}
                  </p>
                  <p className="text-mtogo-text-secondary text-sm tabular-nums">
                    {copy.bonusFinalized}: {date(month.finalized_at)}
                  </p>
                  {month.deliveries.length > 0 && (
                    <details className="group -mx-1">
                      <summary className="text-mtogo-text-link focus-visible:ring-mtogo-focus-ring flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
                        {copy.bonusShowDeliveries}
                        <ChevronDownMini
                          aria-hidden
                          className="group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
                        />
                      </summary>
                      <div className="px-1 pt-2">
                        <BonusDeliveries
                          deliveries={month.deliveries}
                          isFinal
                          heading="h4"
                          copy={copy}
                          locale={locale}
                        />
                      </div>
                    </details>
                  )}
                </article>
              ))}
              <p className="text-mtogo-text-secondary text-sm">
                {copy.bonusRounding}
              </p>
            </section>
          )}
        </>
      )}
    </main>
  )
}
