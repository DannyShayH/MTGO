import { getPaymentInfo, isManual } from "@lib/constants"
import { CreditCard } from "@medusajs/icons"
import { Text } from "@modules/common/components/ui"
import { CUSTOMER_CHECKOUT_TEXT, type Locale } from "@dtc/i18n"

/** The chosen payment method, shown while the step is collapsed. */
export function PaymentSummary({
  providerId,
  locale,
}: {
  providerId: string
  locale: Locale
}) {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  const isTestPayment = isManual(providerId)
  return (
    <div className="flex items-start gap-4 rounded-lg border border-mtogo-border-subtle bg-mtogo-surface-page p-4 sm:p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mtogo-surface-card text-mtogo-text-link">
        <CreditCard aria-hidden="true" />
      </span>
      <div className="min-w-0 space-y-1">
        <Text
          className="font-semibold text-mtogo-text-primary"
          data-testid="payment-method-summary"
        >
          {isTestPayment
            ? text.paymentDetails
            : getPaymentInfo(providerId)?.title || providerId}
        </Text>
        <Text
          className="text-sm leading-6 text-mtogo-text-secondary"
          data-testid="payment-details-summary"
        >
          {isTestPayment ? text.testPaymentSummary : text.anotherStepFollows}
        </Text>
      </div>
    </div>
  )
}

/** Gift cards cover the whole basket, so there is no method to choose. */
export function GiftCardSummary({ locale }: { locale: Locale }) {
  return (
    <div className="flex flex-col w-1/3">
      <Text className="txt-medium-plus text-ui-fg-base mb-1">
        {CUSTOMER_CHECKOUT_TEXT[locale].paymentMethod}
      </Text>
      <Text
        className="txt-medium text-ui-fg-subtle"
        data-testid="payment-method-summary"
      >
        Gift card
      </Text>
    </div>
  )
}
