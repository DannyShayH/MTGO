"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { CheckCircleSolid, House, ShoppingBag } from "@medusajs/icons"
import { Alert, Button } from "@medusajs/ui"
import {
  DELIVERY_ARRIVAL_ERRORS,
  DELIVERY_HANDOVER_ERRORS,
  DELIVERY_PICKUP_ERRORS,
  formatText,
  type Locale,
} from "@dtc/i18n"
import {
  checkArrival,
  checkHandover,
  checkPickup,
  confirmHandover,
  confirmPickup,
  recordArrival,
} from "@lib/data/delivery-agent"
import { ownProjection } from "@lib/own-projection"
import { settleAction } from "./action-settle"
import { PRESSABLE, type DeliveryCopy as Copy } from "./copy"
import { SETTLED_AFTER_MS, useStatusChecks } from "./use-status-checks"

export type Milestone = "pickup" | "arrival" | "handover"

type State =
  | { kind: "idle" }
  | { kind: "confirming" }
  | { kind: "pending" }
  | { kind: "checking" }
  | { kind: "not_confirmed" }
  | { kind: "refused"; message: string }

const ACTION = `focus-visible:ring-mtogo-focus-ring min-h-12 w-full text-base focus-visible:ring-2 focus-visible:ring-offset-2 ${PRESSABLE}`

type Outcome =
  { status: "done" | "uncertain" } | { status: "refused"; message: string }

/** A reconciled check: the milestone's own word for recorded, else not, unless unknown. */
const settledAs = (result: string, recorded: string) => {
  if (result === recorded) return "done" as const
  return result === "uncertain" ? ("uncertain" as const) : ("not_done" as const)
}

const UNCERTAIN: Outcome = { status: "uncertain" }

/** Each milestone's icon, matching its step in `DeliveryProgress`. */
const ICONS: Record<Milestone, typeof House> = {
  pickup: ShoppingBag,
  arrival: House,
  handover: CheckCircleSolid,
}

/** The server actions of each confirmation, in one shape. */
const ACTIONS: Record<
  Milestone,
  {
    send: (
      orderId: string,
      identity: string,
      locale: Locale,
    ) => Promise<Outcome>
    check: (orderId: string) => Promise<"done" | "uncertain" | "not_done">
  }
> = {
  pickup: {
    send: async (orderId, identity, locale) => {
      const result = await confirmPickup(orderId, identity)
      if (result.status === "refused")
        return {
          status: "refused",
          message: DELIVERY_PICKUP_ERRORS[locale][result.code],
        }
      return { status: result.status === "picked_up" ? "done" : "uncertain" }
    },
    check: async (orderId) => {
      const result = await checkPickup(orderId)
      return settledAs(result, "picked_up")
    },
  },
  arrival: {
    send: async (orderId, identity, locale) => {
      const result = await recordArrival(orderId, identity)
      if (result.status === "refused")
        return {
          status: "refused",
          message: DELIVERY_ARRIVAL_ERRORS[locale][result.code],
        }
      return { status: result.status === "arrived" ? "done" : "uncertain" }
    },
    check: async (orderId) => {
      const result = await checkArrival(orderId)
      return settledAs(result, "arrived")
    },
  },
  handover: {
    send: async (orderId, identity, locale) => {
      // A recorded handover redirects on the server and never returns.
      const result = await confirmHandover(orderId, identity)
      if (result.status === "refused")
        return {
          status: "refused",
          message: DELIVERY_HANDOVER_ERRORS[locale][result.code],
        }
      return UNCERTAIN
    },
    // A handover the check finds redirects like a recorded one, so the
    // check only ever answers not delivered or uncertain.
    check: async (orderId) =>
      (await checkHandover(orderId)) === "uncertain" ? "uncertain" : "not_done",
  },
}

/** The texts of each confirmation. */
function textsOf(milestone: Milestone, copy: Copy, restaurantName: string) {
  return {
    pickup: {
      open: copy.confirmPickup,
      title: copy.confirmPickupTitle,
      hint: formatText(copy.confirmPickupHint, { restaurant: restaurantName }),
      confirm: copy.confirmCollected,
      pending: copy.confirmingPickup,
      checkingHint: copy.pickupCheckingHint,
      notConfirmed: copy.pickupNotConfirmed,
    },
    arrival: {
      open: copy.recordArrival,
      title: copy.recordArrivalTitle,
      hint: copy.recordArrivalHint,
      confirm: copy.confirmArrived,
      pending: copy.recordingArrival,
      checkingHint: copy.arrivalCheckingHint,
      notConfirmed: copy.arrivalNotConfirmed,
    },
    handover: {
      open: copy.confirmHandover,
      title: copy.confirmHandoverTitle,
      hint: copy.confirmHandoverHint,
      confirm: copy.confirmDelivered,
      pending: copy.confirmingHandover,
      checkingHint: copy.handoverCheckingHint,
      notConfirmed: copy.handoverNotConfirmed,
    },
  }[milestone]
}

/**
 * Confirms a delivery milestone the agent alone can witness: collecting
 * ready food (#160; spec #48 stories 33-35) or handing it over to the
 * Customer or their designated recipient (#161; stories 39, 40), and
 * arriving at the destination, which starts the unreachable-Customer clock
 * and is never handover (#164; story 36). The first
 * tap only asks; the agent then confirms, and only then is the milestone
 * sent. The retry identity is fixed for the card, so a double tap or a
 * retry after a lost response keeps the original time. Without a server
 * answer it shows Checking status and reconciles from the server's view;
 * nothing shows as recorded until the server says so. Each answer carries
 * the server's refreshed page (#270): a recorded pickup or arrival renders
 * the workspace again, and a recorded handover redirects to its completion
 * notice, so nothing here refreshes or navigates after an answer.
 */
export function ConfirmMilestone({
  milestone,
  orderId,
  restaurantName,
  retryIdentity,
  locale,
  copy,
  secondary = false,
}: {
  milestone: Milestone
  orderId: string
  restaurantName: string
  retryIdentity: string
  locale: Locale
  copy: Copy
  /** A secondary opener, when another action on the card is the main one. */
  secondary?: boolean
}) {
  const router = useRouter()
  // A background refresh renders a new prop; a retry must reuse the first.
  const [identity] = useState(retryIdentity)
  const [state, setState] = useState<State>({ kind: "idle" })
  const message = useRef<HTMLDivElement>(null)
  const question = useRef<HTMLHeadingElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const sentAt = useRef(0)
  const text = textsOf(milestone, copy, restaurantName)
  const Icon = ICONS[milestone]
  const questionId = `${milestone}-question`

  const check = useCallback(async () => {
    const result = await settleAction(
      ACTIONS[milestone].check(orderId),
      "uncertain" as const,
    )
    // Recorded: the answer re-rendered the page or redirected.
    if (typeof result !== "string") return result.status
    if (result === "done") return result
    if (
      result === "uncertain" ||
      Date.now() - sentAt.current < SETTLED_AFTER_MS
    )
      return "uncertain"
    setState({ kind: "not_confirmed" })
    // The check read without rendering; show the server's view once.
    router.refresh()
    return result
  }, [orderId, milestone, router])

  useStatusChecks(state.kind === "checking", check)

  useEffect(() => {
    if (state.kind === "confirming") question.current?.focus()
    else if (state.kind !== "idle" && state.kind !== "pending")
      message.current?.focus()
  }, [state.kind])

  const send = async () => {
    setState({ kind: "pending" })
    sentAt.current = Date.now()
    const finish = ownProjection.begin("delivery")
    const result = await settleAction(
      ACTIONS[milestone].send(orderId, identity, locale),
      UNCERTAIN,
    )
    finish(result.status === "done" || result.status === "navigating")
    // Recorded: stays pending until the refreshed page replaces this control.
    if (result.status === "done" || result.status === "navigating") {
      return
    }
    if (result.status === "refused")
      return setState({ kind: "refused", message: result.message })
    setState({ kind: "checking" })
  }

  const notYet = () => {
    setState({ kind: "idle" })
    requestAnimationFrame(() => opener.current?.focus())
  }

  if (state.kind === "confirming" || state.kind === "pending")
    return (
      <section
        aria-labelledby={questionId}
        aria-describedby={`${questionId}-hint`}
        className="bg-mtogo-surface-selected flex flex-col gap-3 rounded-lg p-4"
      >
        <h4
          id={questionId}
          ref={question}
          tabIndex={-1}
          className="text-mtogo-text-primary rounded text-base font-semibold"
        >
          {text.title}
        </h4>
        <p
          id={`${questionId}-hint`}
          className="text-mtogo-text-secondary break-words text-sm"
        >
          {text.hint}
        </p>
        <Button
          type="button"
          size="large"
          onClick={send}
          disabled={state.kind === "pending"}
          isLoading={state.kind === "pending"}
          className={ACTION}
        >
          {state.kind === "pending" ? text.pending : text.confirm}
        </Button>
        <Button
          type="button"
          size="large"
          variant="secondary"
          onClick={notYet}
          disabled={state.kind === "pending"}
          className={ACTION}
        >
          {copy.notYet}
        </Button>
      </section>
    )

  return (
    <div className="flex flex-col gap-2">
      {state.kind === "checking" && (
        <div ref={message} tabIndex={-1} role="status" className="rounded">
          <Alert variant="warning">
            <span className="flex flex-col gap-1">
              <span>{copy.checking}</span>
              <span className="text-ui-fg-subtle">{text.checkingHint}</span>
            </span>
          </Alert>
        </div>
      )}
      {state.kind === "not_confirmed" && (
        <div ref={message} tabIndex={-1} role="status" className="rounded">
          <Alert variant="info">{text.notConfirmed}</Alert>
        </div>
      )}
      {state.kind === "refused" && (
        <div ref={message} tabIndex={-1} className="rounded">
          <Alert variant="error" role="alert">
            {state.message}
          </Alert>
        </div>
      )}
      {/* After a refusal the server's refreshed view decides whether the action is still offered. */}
      <Button
        ref={opener}
        type="button"
        size="large"
        variant={secondary ? "secondary" : "primary"}
        onClick={() => setState({ kind: "confirming" })}
        disabled={state.kind === "checking"}
        className={ACTION}
      >
        {state.kind !== "checking" && <Icon aria-hidden />}
        {state.kind === "checking" ? copy.checking : text.open}
      </Button>
    </div>
  )
}
