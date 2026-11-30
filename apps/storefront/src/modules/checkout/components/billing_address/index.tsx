import {
  CUSTOMER_ADDRESS_TEXT,
  CUSTOMER_CHECKOUT_TEXT,
  type Locale,
  DANISH_PHONE_PREFIX,
  nationalPhoneOf,
} from "@dtc/i18n"
import { HttpTypes } from "@medusajs/types"
import { useTownFromPostalCode } from "@lib/hooks/use-town-from-postal-code"
import Input from "@modules/common/components/input"
import React, { useState } from "react"
import CountrySelect from "../country-select"

const BillingAddress = ({
  cart,
  locale,
  errors = {},
}: {
  cart: HttpTypes.StoreCart | null
  locale: Locale
  errors?: Record<string, string>
}) => {
  const text = CUSTOMER_CHECKOUT_TEXT[locale]
  const addressText = CUSTOMER_ADDRESS_TEXT[locale]
  const [formData, setFormData] = useState<Record<string, string>>({
    "billing_address.first_name": cart?.billing_address?.first_name || "",
    "billing_address.last_name": cart?.billing_address?.last_name || "",
    "billing_address.address_1": cart?.billing_address?.address_1 || "",
    "billing_address.company": cart?.billing_address?.company || "",
    "billing_address.postal_code": cart?.billing_address?.postal_code || "",
    "billing_address.city": cart?.billing_address?.city || "",
    "billing_address.country_code": cart?.billing_address?.country_code || "",
    "billing_address.province": cart?.billing_address?.province || "",
    "billing_address.phone": nationalPhoneOf(cart?.billing_address?.phone),
  })

  useTownFromPostalCode(
    formData["billing_address.postal_code"],
    formData["billing_address.city"],
    (town) =>
      setFormData((previous) => ({
        ...previous,
        "billing_address.city": town,
      })),
  )

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLInputElement | HTMLSelectElement
    >,
  ) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label={addressText.firstName}
          name="billing_address.first_name"
          error={errors["billing_address.first_name"]}
          autoComplete="given-name"
          value={formData["billing_address.first_name"]}
          onChange={handleChange}
          required
          data-testid="billing-first-name-input"
        />
        <Input
          label={addressText.lastName}
          name="billing_address.last_name"
          error={errors["billing_address.last_name"]}
          autoComplete="family-name"
          value={formData["billing_address.last_name"]}
          onChange={handleChange}
          required
          data-testid="billing-last-name-input"
        />
        <Input
          label={addressText.street}
          name="billing_address.address_1"
          error={errors["billing_address.address_1"]}
          autoComplete="address-line1"
          value={formData["billing_address.address_1"]}
          onChange={handleChange}
          required
          data-testid="billing-address-input"
        />
        <Input
          label={addressText.company}
          name="billing_address.company"
          error={errors["billing_address.company"]}
          value={formData["billing_address.company"]}
          onChange={handleChange}
          autoComplete="organization"
          data-testid="billing-company-input"
        />
        <Input
          label={addressText.postalCode}
          name="billing_address.postal_code"
          error={errors["billing_address.postal_code"]}
          autoComplete="postal-code"
          value={formData["billing_address.postal_code"]}
          onChange={handleChange}
          required
          data-testid="billing-postal-input"
        />
        <Input
          label={addressText.city}
          name="billing_address.city"
          error={errors["billing_address.city"]}
          autoComplete="address-level2"
          value={formData["billing_address.city"]}
          onChange={handleChange}
        />
        <CountrySelect
          locale={locale}
          aria-label={text.country}
          name="billing_address.country_code"
          aria-invalid={!!errors["billing_address.country_code"]}
          autoComplete="country"
          region={cart?.region}
          value={formData["billing_address.country_code"]}
          onChange={handleChange}
          required
          data-testid="billing-country-select"
        />
        <Input
          label={addressText.province}
          name="billing_address.province"
          error={errors["billing_address.province"]}
          autoComplete="address-level1"
          value={formData["billing_address.province"]}
          onChange={handleChange}
          data-testid="billing-province-input"
        />
        <Input
          label={addressText.phone}
          name="billing_address.phone"
          prefix={DANISH_PHONE_PREFIX}
          type="tel"
          inputMode="tel"
          error={errors["billing_address.phone"]}
          autoComplete="tel"
          value={formData["billing_address.phone"]}
          onChange={handleChange}
          data-testid="billing-phone-input"
        />
      </div>
    </>
  )
}

export default BillingAddress
