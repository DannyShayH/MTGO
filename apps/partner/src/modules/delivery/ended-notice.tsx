import { CheckCircleSolid, ExclamationCircleSolid } from "@medusajs/icons"
import { formatText } from "@dtc/i18n"
import type { CompletedDelivery } from "@lib/data/delivery-agent"
import type { DeliveryCopy } from "./copy"

const NOTICE = "flex items-start gap-2 rounded-lg p-4 text-base"

/** Why the current delivery is gone: handed over (#161) or cancelled (#199). */
export function EndedNotice({
  delivery,
  canClaimNext,
  copy,
  formatTime,
}: {
  delivery: CompletedDelivery
  /** The agent is free, so the notice points to the available work. */
  canClaimNext: boolean
  copy: DeliveryCopy
  formatTime: (value: string) => string
}) {
  const isDelivered = delivery.outcome === "delivered"
  const Icon = isDelivered ? CheckCircleSolid : ExclamationCircleSolid
  return (
    <div
      role="status"
      className={`${NOTICE} ${
        isDelivered
          ? "bg-mtogo-status-success-surface text-mtogo-status-success-text"
          : "bg-mtogo-status-warning-surface text-mtogo-status-warning-text"
      }`}
    >
      <Icon aria-hidden className="mt-0.5 shrink-0" />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-semibold">
          {isDelivered ? copy.completedTitle : copy.cancelledTitle}
        </span>
        <span className="break-words">
          {delivery.restaurant_name}{" "}
          <span className="tabular-nums">#{delivery.order_reference}</span>
        </span>
        <span className="tabular-nums">
          {formatText(isDelivered ? copy.completedAt : copy.cancelledAt, {
            time: formatTime(delivery.ended_at),
          })}
        </span>
        {canClaimNext && <span>{copy.completedNext}</span>}
      </span>
    </div>
  )
}
