import { RESTAURANT_STATEMENTS_TEXT } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import { StatementSkeleton } from "@modules/statements/components/statement-skeleton"

/** The Statements page's shape while it loads: never an empty month. */
export default async function Loading() {
  const { locale } = await getMessages()
  return (
    <div className="max-w-6xl">
      <StatementSkeleton
        label={RESTAURANT_STATEMENTS_TEXT[locale].loading}
        header
      />
    </div>
  )
}
