import { RadioGroup } from "@headlessui/react"
import { isManual, isStripeLike } from "@lib/constants"
import PaymentContainer, {
  StripePaymentContainer,
} from "@modules/checkout/components/payment-container"
import { CUSTOMER_CHECKOUT_TEXT, type Locale } from "@dtc/i18n"
import type { Dispatch, SetStateAction } from "react"

/** The choice between payment methods, with Stripe's own card form inside its option. */
export default function PaymentMethods({
  methods,
  selected,
  onSelect,
  setError,
  setPaymentComplete,
  locale,
}: {
  methods: { id: string }[]
  selected: string
  onSelect: (method: string) => void
  setError: Dispatch<SetStateAction<string | null>>
  setPaymentComplete: Dispatch<SetStateAction<boolean>>
  locale: Locale
}) {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  return (
    <RadioGroup value={selected} onChange={onSelect}>
      {methods.map(({ id }) => (
        <div key={id}>
          {isStripeLike(id) ? (
            <StripePaymentContainer
              paymentProviderId={id}
              selectedPaymentOptionId={selected}
              setError={setError}
              setPaymentComplete={setPaymentComplete}
            />
          ) : (
            <PaymentContainer
              paymentProviderId={id}
              selectedPaymentOptionId={selected}
              label={
                isManual(id) ? text.testPaymentSummary : text.paymentMethod
              }
            />
          )}
        </div>
      ))}
    </RadioGroup>
  )
}
