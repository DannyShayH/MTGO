import { Metadata } from "next"
import { retrieveCurrentCart } from "@lib/data/current-cart"
import { retrieveCustomer } from "@lib/data/current-customer"
import { getCustomerLocale } from "@lib/data/customer-locale"
import { getBaseURL } from "@lib/util/env"
import CartMismatchBanner from "@modules/layout/components/cart-mismatch-banner"
import Footer from "@modules/layout/templates/footer"
import Nav from "@modules/layout/templates/nav"

export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default async function PageLayout(props: { children: React.ReactNode }) {
  // The two reads do not depend on each other, so they run together.
  const [customer, cart] = await Promise.all([
    retrieveCustomer(),
    retrieveCurrentCart(),
  ])
  const locale = await getCustomerLocale(customer)

  return (
    <>
      <Nav />
      {customer && cart && (
        <CartMismatchBanner customer={customer} cart={cart} locale={locale} />
      )}

      {props.children}
      <Footer />
    </>
  )
}
