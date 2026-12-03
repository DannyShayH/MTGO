import {
  Alert,
  Button,
  FocusModal,
  Label,
  RadioGroup,
  Text,
  Textarea,
} from "@medusajs/ui"
import { useMutation, useQuery } from "@tanstack/react-query"
import { type FormEvent, useId, useState } from "react"
// One free-text bound for every operator and staff reason, as in the
// full-refund confirmation (`REJECTION_REASON_MAX_LENGTH`).
import { DEACTIVATION_REASON_MAX_LENGTH as REASON_MAX_LENGTH } from "../../workflows/restaurants/deactivation-reason"
import {
  REFUND_PERCENTAGES as PERCENTAGES,
  type RefundPercentage as Percentage,
} from "../../workflows/order-operations/refund-percentages"
import { sdk } from "../lib/restaurant-api"
import {
  type CancellationResult,
  describeRefund,
  refusalTextOf,
  money,
  type OnCancelled,
  REFUSALS,
  refusalOf,
} from "./operator-cancel"

type PartialPreview = {
  preview: {
    refund: {
      amount_including_vat: number
      currency_code: string
      refund_percentage?: number
      retained_amount_including_vat?: number
      paid_amount_including_vat?: number
    } | null
  }
}

/** What the confirmation says about the money once a share is chosen. */
function MoneyConsequences({
  percentage,
  preview,
}: Readonly<{
  percentage: Percentage | null
  preview: ReturnType<typeof useQuery<PartialPreview>>
}>) {
  if (!percentage)
    return (
      <Text size="small" className="text-ui-fg-subtle">
        Choose how much of the payment the Customer gets back.
      </Text>
    )
  // The preview refuses a share the cancellation would refuse (#311).
  if (preview.error)
    return (
      <Alert variant="warning">
        {refusalTextOf(preview.error) ??
          "The amounts could not be loaded. Choose the share again, or refresh the page."}
      </Alert>
    )
  const refund = preview.data?.preview.refund
  if (!preview.data) return <Text size="small">Loading the amounts…</Text>
  if (!refund || refund.paid_amount_including_vat === undefined)
    return <Alert variant="warning">{REFUSALS.nothing_to_refund}</Alert>
  const currency = refund.currency_code
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-ui-fg-base txt-small">
      <dt className="text-ui-fg-subtle">Customer paid</dt>
      <dd className="text-right tabular-nums">
        {money(refund.paid_amount_including_vat, currency)}
      </dd>
      <dt className="text-ui-fg-subtle">Refunded to the Customer</dt>
      <dd className="text-right font-medium tabular-nums">
        {money(refund.amount_including_vat, currency)}
      </dd>
      <dt className="text-ui-fg-subtle">Retained by MTOGO</dt>
      <dd className="text-right tabular-nums">
        {money(refund.retained_amount_including_vat ?? 0, currency)}
      </dd>
    </dl>
  )
}

/**
 * Cancel with partial refund (#293; ADR-0025): the operator chooses 25, 50 or
 * 75% (none chosen at first), sees what the Customer paid, gets back and what
 * MTOGO retains, and gives a reason. The server decides with the same guarded
 * rule as Cancel with full refund and refuses food not yet in preparation; a
 * repeat returns the recorded outcome, so a double click is harmless.
 */
export function PartialRefundCancelModal({
  orderId,
  orderReference,
  onClose,
  onCancelled,
}: Readonly<{
  orderId: string
  orderReference: number | null
  onClose: () => void
  onCancelled: OnCancelled
}>) {
  const ids = useId()
  const [percentage, setPercentage] = useState<Percentage | null>(null)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  // The server computes the shares with the cancellation's own exact
  // calculation; the page only formats them.
  const preview = useQuery({
    queryKey: ["operator-cancel-preview", orderId, percentage],
    queryFn: () =>
      sdk.client.fetch<PartialPreview>(
        `/admin/orders/${orderId}/operator-cancel`,
        { query: { refund_percentage: percentage } },
      ),
    enabled: percentage !== null,
  })
  const cancel = useMutation({
    mutationFn: (body: { reason: string; refund_percentage: Percentage }) =>
      sdk.client.fetch<{ cancellation: CancellationResult }>(
        `/admin/orders/${orderId}/operator-cancel`,
        { method: "POST", body },
      ),
    onSuccess: ({ cancellation }) => {
      const order = orderReference ? `Order #${orderReference}` : "The Order"
      const what = cancellation.cancelled_now
        ? `${order} is cancelled.`
        : `${order} was already cancelled.`
      const delivery =
        cancellation.delivery?.outcome === "cancelled"
          ? " Its delivery ended and the agent is free for new work."
          : ""
      onCancelled(
        `${what}${delivery} ${describeRefund(cancellation)}`,
        cancellation.refund?.status === "failed",
      )
      onClose()
    },
    onError: (failure) => setError(refusalOf(failure) ?? ""),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!percentage) {
      setError(REFUSALS.refund_percentage_invalid)
      return
    }
    if (!reason.trim()) {
      setError(REFUSALS.operator_cancellation_reason_required)
      return
    }
    setError("")
    cancel.mutate({ reason, refund_percentage: percentage })
  }
  return (
    <FocusModal
      open
      onOpenChange={(open) => {
        if (!open && !cancel.isPending) onClose()
      }}
    >
      <FocusModal.Content>
        <FocusModal.Header>
          <FocusModal.Title>
            Cancel {orderReference ? `Order #${orderReference}` : "this Order"}{" "}
            with partial refund
          </FocusModal.Title>
        </FocusModal.Header>
        <FocusModal.Body className="overflow-auto">
          <form
            noValidate
            onSubmit={submit}
            className="mx-auto flex w-full max-w-lg flex-col gap-6 p-6"
          >
            <Text size="small" className="text-ui-fg-subtle">
              For an Order the Customer is partly responsible for after the food
              was prepared. This cannot be undone. The Restaurant stops the
              Order, an active delivery ends and its agent is freed. The
              Restaurant still gets its prepared-food credit.
            </Text>
            <fieldset className="flex flex-col gap-2">
              <legend className="txt-compact-small-plus mb-2">
                Refund to the Customer
              </legend>
              <RadioGroup
                value={percentage === null ? "" : String(percentage)}
                onValueChange={(value) => {
                  setPercentage(Number(value) as Percentage)
                  if (error === REFUSALS.refund_percentage_invalid) setError("")
                }}
                className="flex flex-wrap gap-x-6 gap-y-2"
              >
                {PERCENTAGES.map((share) => (
                  <div key={share} className="flex items-center gap-2">
                    <RadioGroup.Item
                      value={String(share)}
                      id={`${ids}-${share}`}
                    />
                    <Label htmlFor={`${ids}-${share}`}>{share}%</Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
            <div aria-live="polite">
              <MoneyConsequences percentage={percentage} preview={preview} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${ids}-reason`}>Reason</Label>
              <Textarea
                id={`${ids}-reason`}
                required
                maxLength={REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value)
                  if (error === REFUSALS.operator_cancellation_reason_required)
                    setError("")
                }}
              />
              <Text size="small" className="text-ui-fg-subtle">
                Kept with the Order for operators. Restaurant staff and the
                Customer do not see it.
              </Text>
            </div>
            {error && <Alert variant="error">{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={cancel.isPending}
              >
                Keep Order
              </Button>
              <Button
                type="submit"
                variant="danger"
                isLoading={cancel.isPending}
              >
                Cancel with partial refund
              </Button>
            </div>
          </form>
        </FocusModal.Body>
      </FocusModal.Content>
    </FocusModal>
  )
}
