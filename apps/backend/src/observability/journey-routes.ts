/**
 * The routes of the Customer, kitchen and Delivery agent journeys, as the
 * matched route pattern labels them. The exporter starts their success
 * counters and durations at 0, so `increase()` and `rate()` count the first
 * request after a deploy instead of a series that appears at 1 (#285).
 * A route not listed still appears on first use.
 */
export const JOURNEY_ROUTES = [
  // Customer: browse, basket, checkout and the Order page.
  { method: "GET", route: "/store/restaurants" },
  { method: "GET", route: "/store/restaurants/:id/menu" },
  { method: "GET", route: "/store/restaurants/:id/basket-dishes" },
  { method: "POST", route: "/store/carts" },
  { method: "GET", route: "/store/carts/:id" },
  { method: "POST", route: "/store/carts/:id" },
  { method: "POST", route: "/store/carts/:id/line-items" },
  { method: "POST", route: "/store/carts/:id/line-items/:line_id" },
  { method: "DELETE", route: "/store/carts/:id/line-items/:line_id" },
  { method: "POST", route: "/store/carts/:id/customer" },
  { method: "POST", route: "/store/carts/:id/checkout-address" },
  { method: "GET", route: "/store/carts/:id/basket-review" },
  { method: "POST", route: "/store/payment-collections" },
  { method: "POST", route: "/store/payment-collections/:id/payment-sessions" },
  { method: "POST", route: "/store/carts/:id/complete" },
  { method: "GET", route: "/store/orders" },
  { method: "GET", route: "/store/orders/:id" },
  { method: "GET", route: "/store/orders/:id/tracking" },
  { method: "POST", route: "/store/orders/:id/feedback" },
  // Restaurant staff.
  { method: "GET", route: "/partner/orders" },
  { method: "GET", route: "/partner/orders/:id" },
  { method: "POST", route: "/partner/orders/:id/accept" },
  { method: "POST", route: "/partner/orders/:id/start-preparation" },
  { method: "POST", route: "/partner/orders/:id/ready" },
  // Delivery agent.
  { method: "GET", route: "/partner/delivery-agent/available" },
  { method: "POST", route: "/partner/delivery-agent/available/:id/claim" },
  { method: "GET", route: "/partner/delivery-agent/current" },
  { method: "POST", route: "/partner/deliveries/:id/pickup" },
  { method: "POST", route: "/partner/deliveries/:id/arrive" },
  { method: "POST", route: "/partner/deliveries/:id/deliver" },
  { method: "GET", route: "/partner/delivery-agent/bonus" },
] as const
