import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  NATIVE_FULFILLMENT_OWED_EVENT,
  settleNativeFulfillmentWorkflow,
} from "../workflows/delivery/native-fulfillment"

/**
 * Brings Medusa's fulfillment in line with a committed pickup or handover
 * after the agent's request answered (#285). A failure is logged and stays
 * owed in the delivery record, so the recovery sweep finishes it.
 */
export default async function settleNativeFulfillmentHandler({
  event: { data },
  container,
}: SubscriberArgs<{ order_id: string }>) {
  await settleNativeFulfillmentWorkflow(container).run({
    input: { order_id: data.order_id },
  })
}

export const config: SubscriberConfig = {
  event: NATIVE_FULFILLMENT_OWED_EVENT,
}
