import { Alert, Button, Container, Heading, Text, Tooltip } from "@medusajs/ui"
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import { sdk } from "../lib/restaurant-api"
import {
  openOrderStageLabels,
  type OpenOrderStage,
} from "../lib/operations-api"
import { money, type OnCancelled, RefundsLink } from "./operator-cancel"
import { PartialRefundCancelModal } from "./partial-refund-cancel"

const PAGE_SIZE = 20

/** One row of `GET /admin/operations/open-orders` (#293). */
type OpenOrder = {
  order_id: string
  order_reference: number | null
  restaurant: { id: string; name: string | null }
  stage: OpenOrderStage
  accepted_at: string
  preparation_started_at: string | null
  total: { amount_including_vat: number; currency_code: string } | null
  available_actions: "cancel_with_partial_refund"[]
}

type OpenOrdersPage = {
  open_orders: OpenOrder[]
  count: number
  limit: number
  offset: number
}

/** "Accepted 12 min ago", or hours and minutes for older work. */
const acceptedAgo = (acceptedAt: string, now: number) => {
  const minutes = Math.max(
    0,
    Math.floor((now - new Date(acceptedAt).getTime()) / 60_000),
  )
  if (minutes < 60) return `Accepted ${minutes} min ago`
  return `Accepted ${Math.floor(minutes / 60)} h ${minutes % 60} min ago`
}

function CancelAction({
  order,
  onCancelled,
}: Readonly<{ order: OpenOrder; onCancelled: OnCancelled }>) {
  const [isOpen, setIsOpen] = useState(false)
  if (!order.available_actions.includes("cancel_with_partial_refund"))
    // Disabled buttons take no focus, so the hint is also written out.
    return (
      <div className="flex flex-col items-start gap-1 md:items-end">
        <Tooltip content="Only prepared food can be cancelled with a partial refund.">
          <span>
            <Button size="small" variant="secondary" disabled>
              Cancel with partial refund
            </Button>
          </span>
        </Tooltip>
        <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
          Preparation not started
        </Text>
      </div>
    )
  return (
    <>
      <Button size="small" variant="secondary" onClick={() => setIsOpen(true)}>
        Cancel with partial refund
      </Button>
      {isOpen && (
        <PartialRefundCancelModal
          orderId={order.order_id}
          orderReference={order.order_reference}
          onClose={() => setIsOpen(false)}
          onCancelled={onCancelled}
        />
      )}
    </>
  )
}

/**
 * The Operations page's Open Orders table (#293): every accepted, unfinished
 * Order across all Restaurants, oldest acceptance first, 20 per page, each
 * with Cancel with partial refund once preparation started. After a
 * cancellation the table and the page's figures are read again.
 */
export function OpenOrdersTable() {
  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [cancelled, setCancelled] = useState<{
    message: string
    refundFailed: boolean
  } | null>(null)
  const list = useQuery({
    queryKey: ["admin-open-orders", offset],
    queryFn: () =>
      sdk.client.fetch<OpenOrdersPage>("/admin/operations/open-orders", {
        query: { limit: PAGE_SIZE, offset },
      }),
    placeholderData: keepPreviousData,
  })
  const onCancelled: OnCancelled = (message, refundFailed) => {
    setCancelled({ message, refundFailed })
    void queryClient.invalidateQueries({ queryKey: ["admin-open-orders"] })
    void queryClient.invalidateQueries({ queryKey: ["admin-operations"] })
  }
  const rows = list.data?.open_orders ?? []
  const total = list.data?.count ?? 0
  const now = Date.now()
  return (
    <Container
      className="divide-y p-0"
      aria-labelledby="operations-open-orders-table"
    >
      <div className="flex flex-col gap-1 px-6 py-4">
        <Heading level="h3" id="operations-open-orders-table">
          Open Orders
        </Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          Every accepted Order not yet handed over, across all Restaurants,
          oldest acceptance first. Cancel with partial refund when the Customer
          is partly responsible after the food was prepared.
        </Text>
      </div>
      {cancelled && (
        <div className="px-6 py-4">
          <Alert
            variant={cancelled.refundFailed ? "warning" : "success"}
            dismissible
          >
            {cancelled.message} {cancelled.refundFailed && <RefundsLink />}
          </Alert>
        </div>
      )}
      {list.error && (
        <div className="px-6 py-4">
          <Alert variant="error">Could not load the Open Orders.</Alert>
        </div>
      )}
      {list.isLoading && (
        <Text size="small" className="px-6 py-4 text-ui-fg-subtle">
          Loading the Open Orders…
        </Text>
      )}
      {list.data && rows.length === 0 && (
        <Text size="small" className="px-6 py-6 text-ui-fg-subtle">
          No accepted Order is waiting to be handed over.
        </Text>
      )}
      {rows.map((order) => (
        <div
          key={order.order_id}
          className="flex flex-col gap-3 px-6 py-3 md:flex-row md:items-center md:justify-between"
        >
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <Link
                to={`/orders/${order.order_id}`}
                className="txt-compact-small-plus text-ui-fg-interactive underline"
              >
                Order #{order.order_reference ?? "unknown"}
              </Link>
              <Text
                size="small"
                leading="compact"
                weight="plus"
                className="min-w-0 [overflow-wrap:anywhere]"
              >
                {order.restaurant.name ?? "Unknown Restaurant"}
              </Text>
            </div>
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {openOrderStageLabels[order.stage]} ·{" "}
              {acceptedAgo(order.accepted_at, now)}
              {order.total &&
                ` · ${money(order.total.amount_including_vat, order.total.currency_code)} paid`}
            </Text>
          </div>
          <CancelAction order={order} onCancelled={onCancelled} />
        </div>
      ))}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2 px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {offset + 1}–{offset + rows.length} of {total}
          </Text>
          <div className="flex gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            >
              Previous
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={offset + rows.length >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </Container>
  )
}
