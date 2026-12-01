import { getCustomerLocale } from "@lib/data/customer-locale"
import { Metadata } from "next"

import Overview from "@modules/account/components/overview"
import { notFound } from "next/navigation"
import { retrieveCustomer } from "@lib/data/current-customer"
import { listOrders } from "@lib/data/orders"

export const metadata: Metadata = {
  title: "Account",
  description: "Overview of your account activity.",
}

export default async function OverviewTemplate() {
  const customer = await retrieveCustomer().catch(() => null)

  // Next renders this slot for a signed-out visitor too; asking for their
  // Orders then only logs a 401 (#285).
  if (!customer) {
    notFound()
  }
  const orders = (await listOrders(5).catch(() => null)) || null

  return (
    <Overview
      customer={customer}
      orders={orders}
      locale={await getCustomerLocale(customer)}
    />
  )
}
