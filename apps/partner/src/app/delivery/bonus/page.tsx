import Link from "next/link"
import { notFound, unstable_rethrow } from "next/navigation"
import { ArrowLeftMini } from "@medusajs/icons"
import { DELIVERY_AGENT_TEXT, formatExactDkk, formatText } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import {
  getAgentBonus,
  requireDeliveryAgent,
  signOutDeliveryAgent,
} from "@lib/data/delivery-agent"
import { BrandMark } from "@modules/common/components/brand-mark"
import { DeliveryHeader } from "@modules/delivery/delivery-header"
import { CARD, PRESSABLE } from "@modules/delivery/copy"
import { dateTimeFormatter } from "@modules/delivery/format"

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
          <p className="text-mtogo-text-secondary text-sm tabular-nums">
            {copy.bonusProvisional} · {bonus.month}
          </p>
          {bonus.estimate ? (
            <section className={`${CARD} flex flex-col gap-1 break-words p-4`}>
              <p className="text-mtogo-text-primary text-xl font-semibold tabular-nums">
                {formatText(copy.bonusSoFar, {
                  amount: dkk(bonus.estimate.amount),
                })}
              </p>
              <p className="text-mtogo-text-secondary">
                {formatText(copy.bonusDeliveryCount, {
                  count: bonus.estimate.delivery_count,
                })}
              </p>
            </section>
          ) : (
            <p
              className={`${CARD} text-mtogo-text-primary break-words p-4 font-semibold`}
            >
              {bonus.pool === "none" ? copy.bonusNoPool : copy.bonusNoPoints}
            </p>
          )}
          <p className="text-mtogo-text-secondary text-sm tabular-nums">
            {copy.bonusCalculated}: {date(bonus.calculated_at)}
          </p>
          {bonus.deliveries.length === 0 ? (
            <p className={`${CARD} text-mtogo-text-secondary p-4 text-base`}>
              {copy.bonusEmpty}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {bonus.deliveries.map((delivery) => (
                <li
                  key={delivery.id}
                  className={`${CARD} flex flex-col gap-3 break-words p-4`}
                >
                  {/* What the agent scans for first: which delivery and what it earned. */}
                  <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <h2 className="text-mtogo-text-primary text-base font-semibold tabular-nums">
                      #{delivery.order_reference}
                    </h2>
                    {delivery.calculation && (
                      <p className="text-mtogo-text-primary text-base font-semibold tabular-nums">
                        {delivery.calculation.points} {copy.bonusPoints}
                      </p>
                    )}
                  </header>
                  <div className="text-mtogo-text-secondary flex flex-col gap-0.5 text-sm tabular-nums">
                    <p>{date(delivery.handover_at)}</p>
                    {delivery.picked_up_at && (
                      <p>
                        {copy.bonusPickup}: {date(delivery.picked_up_at)}
                      </p>
                    )}
                  </div>
                  {delivery.calculation ? (
                    <div className="text-mtogo-text-secondary flex flex-col gap-0.5 text-sm tabular-nums">
                      <p>
                        {copy.bonusFood}: {dkk(delivery.calculation.food_value)}
                      </p>
                      <p>
                        {delivery.calculation.time_bonus
                          ? copy.bonusTimeYes
                          : copy.bonusTimeNo}
                      </p>
                      <p>
                        {delivery.calculation.rating_bonus
                          ? copy.bonusRatingYes
                          : copy.bonusRatingNo}
                      </p>
                      {delivery.amount !== null && (
                        <p className="text-mtogo-text-primary mt-1 font-medium">
                          {formatText(copy.bonusDeliveryAmount, {
                            amount: dkk(delivery.amount),
                          })}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-mtogo-text-secondary text-sm">
                      {copy.bonusUnavailable}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}
