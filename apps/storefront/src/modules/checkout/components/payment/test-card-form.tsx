import { CreditCard } from "@medusajs/icons"
import { Button, Input, Text } from "@modules/common/components/ui"
import { CUSTOMER_CHECKOUT_TEXT, type Locale } from "@dtc/i18n"
import {
  exampleTestCard,
  formatTestCardCode,
  formatTestCardExpiry,
  formatTestCardNumber,
  type TestCard,
} from "./test-card"

/** The demo card form of the manual payment method; no real card is charged. */
export default function TestCardForm({
  card,
  onChange,
  locale,
}: {
  card: TestCard
  onChange: (card: TestCard) => void
  locale: Locale
}) {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  return (
    <div className="my-4 rounded-xl border border-mtogo-border-control bg-mtogo-surface-card p-5 sm:p-6">
      <div className="mb-6 flex flex-col items-start gap-3">
        <div className="flex items-center gap-2 font-semibold text-mtogo-text-primary">
          <CreditCard aria-hidden="true" />
          <span>{text.testPaymentSummary}</span>
        </div>
        <Text className="text-mtogo-text-secondary" id="test-payment-help">
          {text.testPaymentNotice}
        </Text>
        <Button
          type="button"
          variant="secondary"
          size="small"
          onClick={() => onChange(exampleTestCard(new Date()))}
        >
          {text.fillTestCard}
        </Button>
      </div>
      <div className="grid min-w-0 gap-5">
        <label
          className="grid gap-2 text-sm font-medium"
          htmlFor="test-card-number"
        >
          {text.testCardNumber}
          <Input
            id="test-card-number"
            className="h-12 font-normal tabular-nums"
            inputMode="numeric"
            autoComplete="off"
            maxLength={19}
            value={card.number}
            placeholder="4242 4242 4242 4242"
            aria-describedby="test-payment-help payment-method-error-message"
            onChange={(event) =>
              onChange({
                ...card,
                number: formatTestCardNumber(event.target.value),
              })
            }
          />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label
            className="grid min-w-0 gap-2 text-sm font-medium"
            htmlFor="test-card-expiry"
          >
            {text.testExpiry}
            <Input
              id="test-card-expiry"
              className="h-12 font-normal tabular-nums"
              autoComplete="off"
              inputMode="numeric"
              maxLength={5}
              placeholder="MM/YY"
              value={card.expiry}
              aria-describedby="payment-method-error-message"
              onChange={(event) =>
                onChange({
                  ...card,
                  expiry: formatTestCardExpiry(event.target.value),
                })
              }
            />
          </label>
          <label
            className="grid min-w-0 gap-2 text-sm font-medium"
            htmlFor="test-card-code"
          >
            {text.testSecurityCode}
            <Input
              id="test-card-code"
              className="h-12 font-normal tabular-nums"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              placeholder="123"
              value={card.code}
              aria-describedby="payment-method-error-message"
              onChange={(event) =>
                onChange({
                  ...card,
                  code: formatTestCardCode(event.target.value),
                })
              }
            />
          </label>
        </div>
      </div>
    </div>
  )
}
