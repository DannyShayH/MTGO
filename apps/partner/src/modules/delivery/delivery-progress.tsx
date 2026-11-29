import { CheckMini, FlagMini, House, ShoppingBag } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import type { CurrentDelivery } from "@lib/data/delivery-agent"
import type { DeliveryCopy } from "./copy"

type Step = {
  label: string
  isDone: boolean
  Icon: typeof House
}

/**
 * Where the current delivery stands, at a glance (#270): Claimed, Picked up,
 * Arrived, Delivered. Done steps show a check, the next one is outlined in
 * teal and marked `aria-current="step"`, and later ones stay grey. It only
 * reads the server's recorded milestones, so it never runs ahead of them.
 * Nothing moves, so there is nothing to reduce for reduced motion.
 */
export function DeliveryProgress({
  delivery,
  copy,
}: {
  delivery: Pick<CurrentDelivery, "picked_up_at" | "arrived_at">
  copy: DeliveryCopy
}) {
  const steps: Step[] = [
    { label: copy.progressClaimed, isDone: true, Icon: CheckMini },
    {
      label: copy.progressPickedUp,
      isDone: !!delivery.picked_up_at,
      Icon: ShoppingBag,
    },
    {
      label: copy.progressArrived,
      isDone: !!delivery.arrived_at,
      Icon: House,
    },
    { label: copy.progressDelivered, isDone: false, Icon: FlagMini },
  ]
  const current = steps.findIndex(({ isDone }) => !isDone)
  return (
    <ol aria-label={copy.progress} className="grid grid-cols-4">
      {steps.map(({ label, isDone, Icon }, index) => {
        const isCurrent = index === current
        return (
          <li
            key={label}
            aria-current={isCurrent ? "step" : undefined}
            className="relative flex min-w-0 flex-col items-center gap-1.5 text-center"
          >
            {/*
              The line to the previous step, teal once this step is reached.
              It ends at the previous circle's centre, so the circles sit on
              `z-10` to stay above the next step's line.
            */}
            {index > 0 && (
              <span
                aria-hidden
                className={clx(
                  "absolute right-1/2 top-3.5 h-0.5 w-full -translate-y-1/2",
                  isDone || isCurrent
                    ? "bg-mtogo-action-primary"
                    : "bg-mtogo-border-subtle",
                )}
              />
            )}
            <span
              aria-hidden
              className={clx(
                "relative z-10 flex size-7 items-center justify-center rounded-full [&_svg]:size-4",
                isDone && "bg-mtogo-action-primary text-mtogo-text-on-primary",
                isCurrent &&
                  "border-mtogo-action-primary bg-mtogo-surface-card text-mtogo-action-primary border-2",
                !isDone &&
                  !isCurrent &&
                  "border-mtogo-border-subtle bg-mtogo-surface-card text-mtogo-text-secondary border",
              )}
            >
              {isDone ? <CheckMini /> : <Icon />}
            </span>
            <span
              className={clx(
                "max-w-full break-words text-xs leading-tight",
                isCurrent
                  ? "text-mtogo-text-primary font-semibold"
                  : "text-mtogo-text-secondary",
              )}
            >
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
