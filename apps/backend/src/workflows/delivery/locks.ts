import { orderOperationLock } from "../order-operations/locks"

/**
 * The agent's capacity key. Assignment, pickup and handover take it before the
 * Order's guard (`orderOperationLock`), always in that order.
 */
export const deliveryAgentLockKey = (agent_id: string) =>
  `delivery-agent:${agent_id}`

/**
 * The keys of a write on one agent's delivery, in the order they are taken
 * (#195): the agent's capacity key, then the Order's guard. Pass them to
 * `executeInOrder`, never to one `execute`.
 */
export const deliveryLockKeys = (input: {
  agent_id: string
  order_id: string
}) => [
  deliveryAgentLockKey(input.agent_id),
  orderOperationLock(input.order_id).key,
]

/** Serializes one delivery's native fulfillment synchronization between a request and the sweep. */
export const nativeFulfillmentLock = (order_id: string) => ({
  key: `delivery-native-fulfillment:${order_id}`,
  timeout: 30,
  ttl: 120,
})
