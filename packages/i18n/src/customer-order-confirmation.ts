import type { Locale } from "./locale.ts"

export const CUSTOMER_ORDER_CONFIRMATION_TEXT: Record<
  Locale,
  {
    title: string
    state: string
    explanation: string
    reference: string
    /** The next Order, from the same Restaurant's menu (#252). */
    orderAgain: string
    /** The page after the handover (#285). */
    delivered: { title: string; explanation: string; feedback: string }
    /** The page of a cancelled Order (#285). */
    cancelled: { title: string; explanation: string }
  }
> = {
  da: {
    title: "Din ordre er modtaget",
    state: "Afventer Restaurantens accept",
    explanation:
      "Betalingen er gennemført. Restauranten skal nu acceptere din ordre.",
    reference: "Ordrenummer",
    orderAgain: "Bestil igen fra samme restaurant",
    delivered: {
      title: "Din ordre er leveret",
      explanation:
        "Velbekomme. Fortæl os gerne, hvordan maden og leveringen var.",
      feedback: "Giv feedback",
    },
    cancelled: {
      title: "Din ordre er annulleret",
      explanation: "Ordren blev annulleret. Du kan se detaljerne herunder.",
    },
  },
  en: {
    title: "Your Order is placed",
    state: "Awaiting Restaurant acceptance",
    explanation:
      "Payment is complete. The Restaurant will now review your Order.",
    reference: "Order number",
    orderAgain: "Order again from this Restaurant",
    delivered: {
      title: "Your Order is delivered",
      explanation: "Enjoy your meal. Tell us how the food and delivery were.",
      feedback: "Give feedback",
    },
    cancelled: {
      title: "Your Order is cancelled",
      explanation: "The Order was cancelled. You can see the details below.",
    },
  },
}
