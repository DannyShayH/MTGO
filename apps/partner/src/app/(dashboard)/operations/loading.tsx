import { RESTAURANT_OPERATIONS_TEXT } from "@dtc/i18n"
import { getMessages } from "@lib/i18n"
import { SkeletonBlock } from "@modules/common/components/skeleton-block"
import { OperationsSkeleton } from "@modules/operations/components/operations-skeleton"

/** The Operations page's shape while it loads: never zeros (#264, #287). */
export default async function Loading() {
  const { locale } = await getMessages()
  return (
    <div className="flex max-w-6xl flex-col gap-8">
      <div aria-hidden="true" className="flex flex-col gap-2">
        <SkeletonBlock onPage className="h-7 w-32" />
        <SkeletonBlock onPage className="h-5 w-full max-w-lg" />
      </div>
      <OperationsSkeleton label={RESTAURANT_OPERATIONS_TEXT[locale].loading} />
    </div>
  )
}
