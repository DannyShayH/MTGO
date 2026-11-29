import {
  formatBonusPoints,
  formatExactDkk,
  formatText,
  type Locale,
} from "@dtc/i18n"
import type { AgentBonusDelivery } from "@lib/data/delivery-agent"
import { CARD, type DeliveryCopy } from "@modules/delivery/copy"
import { dateTimeFormatter } from "@modules/delivery/format"

/**
 * A Bonus month's delivered Orders, each with its points, multipliers and
 * amount. A provisional month's amounts are approximate ("≈"); a finalized
 * month's come from its stored rate and carry no "≈".
 */
export function BonusDeliveries({
  deliveries,
  isFinal,
  heading: Heading,
  copy,
  locale,
}: {
  deliveries: AgentBonusDelivery[]
  isFinal: boolean
  /** Each Order reference's heading level under the month's heading. */
  heading: "h3" | "h4"
  copy: DeliveryCopy
  locale: Locale
}) {
  const date = dateTimeFormatter(locale)
  const dkk = (amount: string) => formatExactDkk(amount, locale)
  return (
    <ul className="flex flex-col gap-3">
      {deliveries.map((delivery) => (
        <li
          key={delivery.id}
          className={`${CARD} flex flex-col gap-3 break-words p-4`}
        >
          {/* What the agent scans for first: which delivery and what it earned. */}
          <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <Heading className="text-mtogo-text-primary text-base font-semibold tabular-nums">
              #{delivery.order_reference}
            </Heading>
            {delivery.calculation && (
              <p className="text-mtogo-text-primary text-base font-semibold tabular-nums">
                {formatBonusPoints(delivery.calculation.points, locale)}{" "}
                {copy.bonusPoints}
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
                  {formatText(
                    isFinal
                      ? copy.bonusFinalDeliveryAmount
                      : copy.bonusDeliveryAmount,
                    { amount: dkk(delivery.amount) },
                  )}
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
  )
}
