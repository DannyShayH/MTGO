import {
  createReviewedCheckout,
  isLocale,
  normalizeCustomerPhone,
  reviewedCheckoutIsComplete,
  validateCustomerAddress,
  type Locale,
  type ReviewedCheckout,
  type ReviewedCheckoutAddress,
} from "@dtc/i18n"

/** The addresses and email the address step saves on the cart. */
type CheckoutAddresses = {
  shipping_address: ReviewedCheckoutAddress
  billing_address: ReviewedCheckoutAddress
  email: string
}

export type CheckoutFormReview =
  | { error: string }
  | {
      orderLanguage: Locale
      addresses: CheckoutAddresses
      review: ReviewedCheckout
    }

/** The form only holds text inputs, so every entry is a string. */
const fieldOf = (formData: FormData, name: string) =>
  String(formData.get(name) ?? "").trim()

const addressOf = (
  formData: FormData,
  group: "shipping_address" | "billing_address",
): ReviewedCheckoutAddress => {
  const field = (name: string) => fieldOf(formData, `${group}.${name}`)
  return {
    first_name: field("first_name"),
    last_name: field("last_name"),
    address_1: field("address_1"),
    address_2: field("address_2"),
    company: field("company"),
    postal_code: field("postal_code"),
    city: field("city"),
    country_code: field("country_code"),
    province: field("province"),
    // A Danish number is typed after a fixed "+45"; it is stored in full.
    phone: normalizeCustomerPhone(field("phone")),
  }
}

const billingAddressOf = (
  formData: FormData,
  shippingAddress: ReviewedCheckoutAddress,
): ReviewedCheckoutAddress =>
  formData.get("same_as_billing") === "on"
    ? shippingAddress
    : // The billing form has no second address line.
      { ...addressOf(formData, "billing_address"), address_2: "" }

/**
 * Reads and checks the address step's form: what the cart stores and the
 * reviewed checkout, or the code of the first problem.
 */
export function reviewCheckoutForm({
  formData,
  customerId,
  cartCustomerId,
  reviewedAt,
}: {
  formData: FormData
  customerId: string
  /** Whose basket it is; undefined when the basket could not be read. */
  cartCustomerId: string | null | undefined
  reviewedAt: string
}): CheckoutFormReview {
  const orderLanguage = fieldOf(formData, "order_language")
  if (!isLocale(orderLanguage)) return { error: "customer_language_invalid" }

  const shippingAddress = addressOf(formData, "shipping_address")
  const addressError = validateCustomerAddress(shippingAddress)
  if (addressError) return { error: addressError }

  if (cartCustomerId !== customerId) return { error: "checkout_cart_not_owned" }

  const email = fieldOf(formData, "email")
  const review = createReviewedCheckout(
    {
      customer_id: customerId,
      destination: shippingAddress,
      contact: {
        first_name: shippingAddress.first_name,
        last_name: shippingAddress.last_name,
        phone: shippingAddress.phone,
        email,
      },
      order_language: orderLanguage,
      requested_delivery_at: fieldOf(formData, "requested_delivery_at") || null,
    },
    reviewedAt,
  )
  if (!reviewedCheckoutIsComplete(review))
    return { error: "checkout_review_incomplete" }

  const billingAddress = billingAddressOf(formData, shippingAddress)
  const billingError = validateCustomerAddress(billingAddress)
  if (billingError) return { error: billingError }

  return {
    orderLanguage,
    addresses: {
      shipping_address: shippingAddress,
      billing_address: billingAddress,
      email,
    },
    review,
  }
}
