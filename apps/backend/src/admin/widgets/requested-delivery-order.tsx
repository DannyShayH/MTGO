import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { DetailWidgetProps, HttpTypes } from "@medusajs/framework/types"
import { Button, Container, Text } from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { requestedDeliveryText } from "../lib/requested-delivery"
import { sdk } from "../lib/restaurant-api"

type RequestedDeliveryResponse = {
  order: {
    order_operation: { requested_delivery_at: string | null } | null
  }
}

/**
 * A Scheduled Order's requested delivery time on Medusa's own Order details
 * page (#304), so an operator can answer a Customer asking when the Order
 * was wanted. It is read through the Order's read-only operation link. An
 * as soon as possible Order, or one placed before operation records, shows
 * nothing, also while it loads, so most Orders never show a placeholder; a
 * failed read offers Retry. Placement is controlled in the Dashboard Editor.
 */
const RequestedDeliveryOrderWidget = ({
  data: order,
}: DetailWidgetProps<HttpTypes.AdminOrder>) => {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["admin-order-requested-delivery", order.id],
    queryFn: () =>
      sdk.client.fetch<RequestedDeliveryResponse>(`/admin/orders/${order.id}`, {
        query: { fields: "id,order_operation.requested_delivery_at" },
      }),
  })
  if (isError)
    return (
      <Container className="flex flex-col gap-3 px-6 py-4" role="alert">
        <Text size="small" leading="compact" className="text-ui-fg-error">
          Could not load the requested delivery time. Try again.
        </Text>
        <div>
          <Button
            size="small"
            variant="secondary"
            isLoading={isFetching}
            onClick={() => refetch()}
          >
            Retry
          </Button>
        </div>
      </Container>
    )
  const requested = requestedDeliveryText(
    data?.order.order_operation?.requested_delivery_at,
  )
  if (!requested) return null
  return (
    <Container className="flex flex-col gap-1 px-6 py-4">
      <Text size="small" leading="compact" weight="plus">
        Scheduled Order
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        Requested delivery: {requested}
      </Text>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side",
  id: "mtogo-requested-delivery-order",
})
export default RequestedDeliveryOrderWidget
