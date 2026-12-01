import { readOrderProgress, retrieveOrder } from "@lib/data/orders"
import { retrieveCustomer } from "@lib/data/current-customer"
import {
  CUSTOMER_ORDER_CONFIRMATION_TEXT,
  reviewedCheckoutLanguage,
} from "@dtc/i18n"
import OrderCompletedTemplate from "@modules/order/templates/order-completed-template"
import { Metadata } from "next"
import { cache } from "react"
import { notFound, redirect } from "next/navigation"

/** The metadata and the page share one Order read per request (#285). */
const readOrder = cache((id: string) => retrieveOrder(id).catch(() => null))

type Props = {
  params: Promise<{ id: string; countryCode: string }>
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id } = await props.params
  const order = await readOrder(id)
  const locale = reviewedCheckoutLanguage(order?.metadata) ?? "da"
  const text = CUSTOMER_ORDER_CONFIRMATION_TEXT[locale]
  return { title: `${text.title} | MTOGO`, description: text.explanation }
}

export default async function OrderConfirmedPage(props: Props) {
  const params = await props.params
  // Signed out: no Order read, so the logs show no 401 (#285).
  if (!(await retrieveCustomer())) {
    const next = `/${params.countryCode}/order/${encodeURIComponent(params.id)}/confirmed`
    redirect(`/${params.countryCode}/account?next=${encodeURIComponent(next)}`)
  }
  // Asked together: each read is authorized on its own, and the page waited
  // on them one after another (#285).
  const [order, progress] = await Promise.all([
    readOrder(params.id),
    readOrderProgress(params.id),
  ])

  if (!order) {
    return notFound()
  }

  return (
    <OrderCompletedTemplate
      order={order}
      locale={reviewedCheckoutLanguage(order.metadata) ?? "da"}
      progress={progress}
    />
  )
}
