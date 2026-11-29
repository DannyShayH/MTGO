import { DELIVERY_AGENT_TEXT } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import { DeliveryLoading } from "@modules/delivery/delivery-loading"

export default async function BonusLoading() {
  const { locale } = await getMessages()
  return <DeliveryLoading text={DELIVERY_AGENT_TEXT[locale].bonusLoading} />
}
