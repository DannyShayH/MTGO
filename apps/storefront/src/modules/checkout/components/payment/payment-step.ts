/** The pending session's method, or the only one there is; otherwise none. */
export const initialPaymentMethod = (
  activeSession: { provider_id: string } | undefined,
  methods: { id: string }[],
) => activeSession?.provider_id ?? (methods.length === 1 ? methods[0].id : "")

/** Medusa's cart type leaves out `gift_cards`, so it is read as optional. */
export const isPaidByGiftCard = (cart: {
  gift_cards?: unknown[]
  total?: number
}) => (cart.gift_cards?.length ?? 0) > 0 && cart.total === 0

/** The step is done, so it can be collapsed to its summary. */
export const isPaymentReady = ({
  hasSession,
  hasDeliveryMethod,
  isGiftCardPayment,
}: {
  hasSession: boolean
  hasDeliveryMethod: boolean
  isGiftCardPayment: boolean
}) => isGiftCardPayment || (hasSession && hasDeliveryMethod)
