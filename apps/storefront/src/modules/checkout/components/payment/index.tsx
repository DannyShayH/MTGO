"use client"
import { isManual, isStripeLike } from "@lib/constants"
import { initiatePaymentSession } from "@lib/data/cart"
import { CheckCircleSolid } from "@medusajs/icons"
import ErrorMessage from "@modules/checkout/components/error-message"
import Divider from "@modules/common/components/divider"
import { Button, Heading, clx } from "@modules/common/components/ui"
import { HttpTypes } from "@medusajs/types"
import { showCheckoutStep } from "@lib/util/show-checkout-step"
import { useEffect, useState } from "react"
import {
  CUSTOMER_CHECKOUT_TEXT,
  cartRefusalToast,
  type CartRefusalCode,
  type Locale,
} from "@dtc/i18n"
import { toast } from "@medusajs/ui"
import { useCheckoutStep } from "@lib/hooks/use-checkout-step"
import StepEditButton from "../step-edit-button"
import PaymentMethods from "./payment-methods"
import { GiftCardSummary, PaymentSummary } from "./payment-summary"
import {
  initialPaymentMethod,
  isPaidByGiftCard,
  isPaymentReady,
} from "./payment-step"
import { EMPTY_TEST_CARD, invalidTestCardField } from "./test-card"
import TestCardForm from "./test-card-form"

const TEST_CARD_ERROR = {
  number: "testCardNumberError",
  expiry: "testExpiryError",
  code: "testCodeError",
} as const

const Payment = ({
  cart,
  availablePaymentMethods,
  locale,
}: {
  cart: HttpTypes.StoreCart
  availablePaymentMethods: { id: string }[]
  locale: Locale
}) => {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  const activeSession = cart.payment_collection?.payment_sessions?.find(
    (paymentSession) => paymentSession.status === "pending",
  )

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paymentComplete, setPaymentComplete] = useState(false)
  const [testCard, setTestCard] = useState(EMPTY_TEST_CARD)
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(
    initialPaymentMethod(activeSession, availablePaymentMethods),
  )

  const isOpen = useCheckoutStep(cart) === "payment"

  /** A toast with what to do next, and the same words inline (#252). */
  const explainRefusal = (code: CartRefusalCode) => {
    const { title, description } = cartRefusalToast(code, locale)
    toast.error(title, { id: "payment-refused", description })
    setError(`${title}. ${description}`)
  }

  const setPaymentMethod = async (method: string) => {
    setError(null)
    setSelectedPaymentMethod(method)
    if (isStripeLike(method)) {
      const refused = await initiatePaymentSession(cart, {
        provider_id: method,
      })
      if (refused) explainRefusal(refused.error.code)
    }
  }

  const isGiftCardPayment = isPaidByGiftCard(cart)
  const paymentReady = isPaymentReady({
    hasSession: !!activeSession,
    hasDeliveryMethod: (cart.shipping_methods?.length ?? 0) > 0,
    isGiftCardPayment,
  })
  const isTestPayment = isManual(selectedPaymentMethod)
  const needsPaymentDetails =
    isStripeLike(selectedPaymentMethod) && !activeSession
  // A single test method needs no choice, only its card form.
  const hasChoice = availablePaymentMethods.length !== 1 || !isTestPayment

  const handleEdit = () => {
    showCheckoutStep("payment")
  }

  /** Explains and focuses the first field to correct; true when none is. */
  const acceptTestCard = () => {
    const invalidField = invalidTestCardField(testCard, new Date())
    setError(invalidField && text[TEST_CARD_ERROR[invalidField]])
    if (invalidField)
      document.getElementById(`test-card-${invalidField}`)?.focus()
    return !invalidField
  }

  /** Starts a session for the chosen method; false when it was refused. */
  const startSession = async () => {
    if (activeSession?.provider_id === selectedPaymentMethod) return true
    const refused = await initiatePaymentSession(cart, {
      provider_id: selectedPaymentMethod,
    })
    if (refused) explainRefusal(refused.error.code)
    return !refused
  }

  const handleSubmit = async () => {
    if (isTestPayment && !acceptTestCard()) return
    setIsLoading(true)
    try {
      const hasStarted = await startSession()
      if (hasStarted && !needsPaymentDetails) {
        setTestCard(EMPTY_TEST_CARD)
        showCheckoutStep("review")
      }
    } catch {
      setError(text.orderNotPlaced)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className={clx(
            "flex flex-row text-3xl-regular gap-x-2 items-baseline",
            {
              "opacity-50 pointer-events-none select-none":
                !isOpen && !paymentReady,
            },
          )}
        >
          {text.payment}
          {!isOpen && paymentReady && <CheckCircleSolid />}
        </Heading>
        {!isOpen && paymentReady && (
          <StepEditButton
            step={text.payment}
            locale={locale}
            onClick={handleEdit}
            data-testid="edit-payment-button"
          />
        )}
      </div>
      <div>
        <div
          className={isOpen ? "block motion-safe:animate-fade-up" : "hidden"}
        >
          {!isGiftCardPayment && availablePaymentMethods.length > 0 && (
            <>
              {hasChoice && (
                <PaymentMethods
                  methods={availablePaymentMethods}
                  selected={selectedPaymentMethod}
                  onSelect={setPaymentMethod}
                  setError={setError}
                  setPaymentComplete={setPaymentComplete}
                  locale={locale}
                />
              )}
              {isTestPayment && (
                <TestCardForm
                  card={testCard}
                  onChange={(card) => {
                    setTestCard(card)
                    setError(null)
                  }}
                  locale={locale}
                />
              )}
            </>
          )}

          {isGiftCardPayment && <GiftCardSummary locale={locale} />}

          <ErrorMessage
            error={error}
            data-testid="payment-method-error-message"
          />

          <Button
            size="large"
            className="mt-6 w-full sm:w-auto"
            onClick={handleSubmit}
            isLoading={isLoading}
            disabled={
              (isStripeLike(selectedPaymentMethod) && !paymentComplete) ||
              (!selectedPaymentMethod && !isGiftCardPayment)
            }
            data-testid="submit-payment-button"
          >
            {needsPaymentDetails
              ? text.enterPaymentDetails
              : text.continueToReview}
          </Button>
        </div>

        <div className={isOpen ? "hidden" : "block"}>
          {paymentReady && activeSession && (
            <PaymentSummary
              providerId={activeSession.provider_id}
              locale={locale}
            />
          )}
          {isGiftCardPayment && !activeSession && (
            <GiftCardSummary locale={locale} />
          )}
        </div>
      </div>
      <Divider className="mt-8" />
    </div>
  )
}

export default Payment
