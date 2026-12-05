const COPENHAGEN_DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  dateStyle: "medium",
  timeStyle: "short",
})

/**
 * A Scheduled Order's requested delivery time as operators read it on the
 * Admin Order page (#304), in English (ADR-0018) and Copenhagen time:
 * "3 Dec 2026, 18:30 (Copenhagen)". Null for an as soon as possible Order,
 * which has no requested time.
 */
export const requestedDeliveryText = (
  requestedDeliveryAt: string | null | undefined,
) =>
  requestedDeliveryAt
    ? `${COPENHAGEN_DATE_TIME.format(new Date(requestedDeliveryAt))} (Copenhagen)`
    : null
