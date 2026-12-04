import {
  Alert,
  Button,
  Container,
  Heading,
  Table,
  Text,
  Tooltip,
} from "@medusajs/ui"
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useState } from "react"
import { Link } from "react-router-dom"
import { sdk } from "../lib/restaurant-api"
import {
  describeOpenOrder,
  type OpenOrder,
  type OpenOrdersPage,
} from "../lib/open-orders"
import { type OnCancelled, RefundsLink } from "./operator-cancel"
import { PartialRefundCancelModal } from "./partial-refund-cancel"

const PAGE_SIZE = 20

function CancelAction({
  order,
  onCancelled,
}: Readonly<{ order: OpenOrder; onCancelled: OnCancelled }>) {
  const [isOpen, setIsOpen] = useState(false)
  if (!order.available_actions.includes("cancel_with_partial_refund"))
    // Disabled buttons take no focus, so the hint is also written out.
    return (
      <div className="flex flex-col items-end gap-1">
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
      {rows.length > 0 && (
        // The table takes the width its columns need and scrolls sideways
        // only when the page is narrower than that.
        <div className="overflow-x-auto">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Order</Table.HeaderCell>
                <Table.HeaderCell>Restaurant</Table.HeaderCell>
                <Table.HeaderCell>Stage</Table.HeaderCell>
                <Table.HeaderCell className="text-right">
                  Total paid
                </Table.HeaderCell>
                <Table.HeaderCell>Age</Table.HeaderCell>
                <Table.HeaderCell className="text-right">
                  <span className="sr-only">Action</span>
                </Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((order) => {
                const row = describeOpenOrder(order, now)
                return (
                  <Table.Row key={order.order_id} className="h-auto">
                    <Table.Cell className="whitespace-nowrap py-3">
                      <Link
                        to={`/orders/${order.order_id}`}
                        className="txt-compact-small-plus text-ui-fg-interactive underline"
                      >
                        {row.reference}
                      </Link>
                    </Table.Cell>
                    <Table.Cell className="py-3">
                      {/* Table cells ignore max-width, so a block inside
                          bounds the column and long names wrap within it. */}
                      <div className="w-max min-w-[8rem] max-w-[16rem] whitespace-normal [overflow-wrap:anywhere]">
                        {row.restaurant}
                      </div>
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap py-3">
                      {row.stage}
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap py-3 text-right tabular-nums">
                      {row.paid}
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap py-3">
                      {row.age}
                    </Table.Cell>
                    <Table.Cell className="whitespace-nowrap py-3 text-right">
                      <CancelAction order={order} onCancelled={onCancelled} />
                    </Table.Cell>
                  </Table.Row>
                )
              })}
            </Table.Body>
          </Table>
        </div>
      )}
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
