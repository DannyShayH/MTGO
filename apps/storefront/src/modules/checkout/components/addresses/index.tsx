"use client"
import { setAddresses } from "@lib/data/cart"
import useToggleState from "@lib/hooks/use-toggle-state"
import { useCheckoutStep } from "@lib/hooks/use-checkout-step"
import { hasDeliveryAddress } from "@lib/util/checkout-step"
import compareAddresses from "@lib/util/compare-addresses"
import { requestedDeliveryChoice } from "@lib/util/requested-delivery"
import { CheckCircleSolid } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import {
  SCHEDULED_DELIVERY_TEXT,
  formatRequestedDelivery,
  CUSTOMER_ADDRESS_TEXT,
  customerAddressErrorMessage,
  findCustomerAddressProblem,
  CUSTOMER_CHECKOUT_TEXT,
  LANGUAGE_NAMES,
  customerCheckoutErrorMessage,
  reviewedCheckoutLanguage,
  type Locale,
} from "@dtc/i18n"
import Divider from "@modules/common/components/divider"
import { Heading, Text } from "@modules/common/components/ui"
import Spinner from "@modules/common/icons/spinner"
import { showCheckoutStep } from "@lib/util/show-checkout-step"
import { locationSearch } from "@lib/util/location-query"
import { toast } from "@medusajs/ui"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { useParams, useRouter } from "next/navigation"
import { useActionState, useRef, useState } from "react"
import BillingAddress from "../billing_address"
import ErrorMessage from "../error-message"
import ShippingAddress from "../shipping-address"
import { SubmitButton } from "../submit-button"
import StepEditButton from "../step-edit-button"

/**
 * An address as Danish addresses are written: name, street with the
 * apartment, then postal code and town. Missing parts leave no stray commas,
 * and the country is left out, since MTOGO only delivers in Denmark.
 */
function AddressLines({
  address,
}: {
  address?: HttpTypes.StoreCartAddress | null
}) {
  const lines = [
    [address?.first_name, address?.last_name],
    [address?.address_1, address?.address_2],
    [address?.postal_code, address?.city],
  ]
    .map((parts) => parts.filter(Boolean).join(" ").trim())
    .filter(Boolean)
  return (
    <>
      {lines.map((line) => (
        <Text key={line} className="txt-medium text-ui-fg-subtle">
          {line}
        </Text>
      ))}
    </>
  )
}

const POSTAL_CODE_FIELD = "shipping_address.postal_code"
const restaurantsSearch = (postalCode: string) =>
  locationSearch({ postal_code: postalCode })

const Addresses = ({
  cart,
  customer,
  locale,
  deliveryTimes,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
  locale: Locale
  deliveryTimes: { at: string; label: string }[]
}) => {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  const reviewedLanguage = reviewedCheckoutLanguage(cart?.metadata)
  const review = cart?.metadata?.mtogo_checkout_review as
    { version?: number; requested_delivery_at?: string | null } | undefined
  const selectedTime =
    review?.version === 2 ? review.requested_delivery_at : null
  // A time placement refused, or one that passed meanwhile, is chosen anew.
  const deliveryChoice = requestedDeliveryChoice(selectedTime, deliveryTimes)

  // Open until a delivery address is entered: a new cart's address holds
  // only the country, which must not read as a finished step.
  const isOpen = useCheckoutStep(cart ?? {}) === "address"

  const { state: sameAsBilling, toggle: toggleSameAsBilling } = useToggleState(
    cart?.shipping_address && cart?.billing_address
      ? compareAddresses(cart?.shipping_address, cart?.billing_address)
      : true,
  )

  const handleEdit = () => {
    showCheckoutStep("address")
  }

  const formRef = useRef<HTMLFormElement>(null)
  const router = useRouter()
  const { countryCode } = useParams<{ countryCode: string }>()
  /** The postcode just refused as unserved, until the Customer edits it (#272). */
  const [unservedPostalCode, setUnservedPostalCode] = useState<string | null>(
    null,
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const explainError = (code: string) =>
    code === "checkout_delivery_failed"
      ? text.deliverySelectionFailed
      : code.startsWith("customer_address_")
        ? customerAddressErrorMessage(code, CUSTOMER_ADDRESS_TEXT[locale])
        : customerCheckoutErrorMessage(code, locale)
  const [message, formAction] = useActionState(
    async (previous: string | null, data: FormData) => {
      const result = await setAddresses(previous, data)
      if (typeof result === "object" && result) {
        // An unserved postcode belongs to its field: say it there and in the
        // toast, offer the Restaurants that do deliver there, and put the
        // Customer back on the postcode to change it (#272).
        const explanation = text.destinationNotServed(
          result.postal_code,
          result.restaurant_name,
        )
        const browse = text.restaurantsDeliveringTo(result.postal_code)
        setFieldErrors({ [POSTAL_CODE_FIELD]: explanation })
        setUnservedPostalCode(result.postal_code)
        toast.error(explanation, {
          id: "checkout-address-error",
          action: {
            label: browse,
            altText: browse,
            onClick: () =>
              router.push(
                `/${countryCode}${restaurantsSearch(result.postal_code)}`,
              ),
          },
        })
        const field = formRef.current?.elements.namedItem(POSTAL_CODE_FIELD)
        if (field instanceof HTMLElement) field.focus()
        return null
      }
      if (result)
        toast.error(explainError(result), { id: "checkout-address-error" })
      return result
    },
    null,
  )

  return (
    <div className="bg-white">
      <div className="flex flex-row items-center justify-between mb-6">
        <Heading
          level="h2"
          className="flex flex-row text-3xl-regular gap-x-2 items-baseline"
        >
          {text.shippingAddress}
          {!isOpen && <CheckCircleSolid />}
        </Heading>
        {!isOpen && (
          <StepEditButton
            step={text.shippingAddress}
            locale={locale}
            onClick={handleEdit}
            data-testid="edit-address-button"
          />
        )}
      </div>
      {isOpen ? (
        <form
          ref={formRef}
          className="motion-safe:animate-fade-up"
          action={formAction}
          onInput={(event) => {
            const target = event.target
            if (
              target instanceof HTMLInputElement ||
              target instanceof HTMLSelectElement
            ) {
              if (target.name === POSTAL_CODE_FIELD) setUnservedPostalCode(null)
              setFieldErrors((previous) => {
                const next = { ...previous }
                delete next[target.name]
                return next
              })
            }
          }}
          noValidate
          onSubmit={(event) => {
            const form = event.currentTarget
            const errors: Record<string, string> = {}
            for (const element of Array.from(form.elements)) {
              if (
                (element instanceof HTMLInputElement ||
                  element instanceof HTMLSelectElement) &&
                !element.validity.valid
              ) {
                errors[element.name] = element.validity.typeMismatch
                  ? text.emailInvalid
                  : text.requiredField
              }
            }
            const data = new FormData(form)
            // Each address the form sends meets the shared address rule,
            // marked on the field it is about.
            for (const prefix of sameAsBilling
              ? ["shipping_address"]
              : ["shipping_address", "billing_address"]) {
              const field = (name: string) =>
                String(data.get(`${prefix}.${name}`) ?? "").trim()
              const problem = findCustomerAddressProblem({
                first_name: field("first_name"),
                last_name: field("last_name"),
                address_1: field("address_1"),
                address_2: field("address_2"),
                company: field("company"),
                province: field("province"),
                postal_code: field("postal_code"),
                city: field("city"),
                country_code: field("country_code"),
                phone: field("phone"),
              })
              if (problem)
                errors[`${prefix}.${problem.field}`] ??=
                  customerAddressErrorMessage(
                    problem.code,
                    CUSTOMER_ADDRESS_TEXT[locale],
                  )
            }
            setFieldErrors(errors)
            if (!Object.keys(errors).length)
              toast.dismiss("checkout-address-error")
            if (Object.keys(errors).length) {
              event.preventDefault()
              toast.error(Object.values(errors)[0], {
                id: "checkout-address-error",
              })
              const target = form.elements.namedItem(Object.keys(errors)[0])
              if (target instanceof HTMLElement) target.focus()
            }
          }}
        >
          <div className="pb-8">
            <ShippingAddress
              errors={fieldErrors}
              customer={customer}
              checked={sameAsBilling}
              onChange={toggleSameAsBilling}
              cart={cart}
              locale={locale}
              postalCodeHelp={
                unservedPostalCode &&
                fieldErrors[POSTAL_CODE_FIELD] && (
                  <LocalizedClientLink
                    href={restaurantsSearch(unservedPostalCode)}
                    className="mt-1 self-start text-sm font-medium text-mtogo-text-primary underline underline-offset-2 hover:text-mtogo-text-secondary"
                    data-testid="unserved-postal-code-restaurants-link"
                  >
                    {text.restaurantsDeliveringTo(unservedPostalCode)}
                  </LocalizedClientLink>
                )
              }
            />

            {!sameAsBilling && (
              <div>
                <Heading
                  level="h2"
                  className="text-3xl-regular gap-x-4 pb-6 pt-8"
                >
                  {text.billingAddress}
                </Heading>

                <BillingAddress
                  cart={cart}
                  locale={locale}
                  errors={fieldErrors}
                />
              </div>
            )}
            {deliveryChoice.stale && (
              <p
                role="status"
                id="requested-delivery-stale"
                className="mt-6 rounded-md border border-mtogo-border-subtle p-3 text-sm"
                data-testid="requested-delivery-stale"
              >
                {SCHEDULED_DELIVERY_TEXT[locale].staleTime(
                  formatRequestedDelivery(deliveryChoice.stale, locale),
                  deliveryTimes.length > 0,
                )}
              </p>
            )}
            {deliveryTimes.length > 0 && (
              <label className="mt-6 flex flex-col gap-2">
                <span>{SCHEDULED_DELIVERY_TEXT[locale].label}</span>
                {/* Mounted again when fresh offered times drop the selected
                    one, so the default follows them after a refusal (#301). */}
                <select
                  key={deliveryChoice.selected}
                  name="requested_delivery_at"
                  defaultValue={deliveryChoice.selected}
                  aria-describedby={
                    deliveryChoice.stale
                      ? "requested-delivery-stale"
                      : undefined
                  }
                  className="min-h-12 rounded-md border border-mtogo-border-subtle px-3"
                >
                  <option value="">
                    {SCHEDULED_DELIVERY_TEXT[locale].asap}
                  </option>
                  <optgroup label={SCHEDULED_DELIVERY_TEXT[locale].later}>
                    {deliveryTimes.map((time) => (
                      <option key={time.at} value={time.at}>
                        {time.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
            )}
            <SubmitButton className="mt-6" data-testid="submit-address-button">
              {text.continueToPayment}
            </SubmitButton>
            <ErrorMessage
              error={message ? explainError(message) : null}
              data-testid="address-error-message"
            />
          </div>
        </form>
      ) : (
        <div>
          <div className="text-small-regular">
            {cart?.shipping_address && hasDeliveryAddress(cart) ? (
              <div className="flex items-start gap-x-8">
                <div className="grid w-full min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  <div
                    className="flex min-w-0 flex-col break-words [overflow-wrap:anywhere]"
                    data-testid="shipping-address-summary"
                  >
                    <Text className="txt-medium-plus text-ui-fg-base mb-1">
                      {text.shippingAddress}
                    </Text>
                    <AddressLines address={cart.shipping_address} />
                  </div>

                  <div
                    className="flex min-w-0 flex-col break-words [overflow-wrap:anywhere] "
                    data-testid="shipping-contact-summary"
                  >
                    <Text className="txt-medium-plus text-ui-fg-base mb-1">
                      {text.contact}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.phone}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.shipping_address.first_name}{" "}
                      {cart.shipping_address.last_name}
                    </Text>
                    <Text className="txt-medium text-ui-fg-subtle">
                      {cart.email}
                    </Text>
                    {selectedTime && (
                      <Text className="txt-medium text-ui-fg-subtle">
                        {SCHEDULED_DELIVERY_TEXT[locale].label}:{" "}
                        {formatRequestedDelivery(selectedTime, locale)}
                      </Text>
                    )}
                    {reviewedLanguage && (
                      <Text className="txt-medium text-ui-fg-subtle">
                        {text.orderLanguage}: {LANGUAGE_NAMES[reviewedLanguage]}
                      </Text>
                    )}
                  </div>

                  <div
                    className="flex min-w-0 flex-col break-words [overflow-wrap:anywhere]"
                    data-testid="billing-address-summary"
                  >
                    <Text className="txt-medium-plus text-ui-fg-base mb-1">
                      {text.billingAddress}
                    </Text>

                    {sameAsBilling ? (
                      <Text className="txt-medium text-ui-fg-subtle">
                        {text.billingSameAsDelivery}
                      </Text>
                    ) : (
                      <>
                        <AddressLines address={cart.billing_address} />
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <Spinner />
              </div>
            )}
          </div>
        </div>
      )}
      <Divider className="mt-8" />
    </div>
  )
}

export default Addresses
