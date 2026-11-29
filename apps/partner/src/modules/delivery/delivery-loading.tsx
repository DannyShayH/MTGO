import { Spinner } from "@medusajs/icons"
import { CARD } from "./copy"

/**
 * The Delivery agent screens' loading state (#270): the same column, width
 * and safe-area padding as the pages, so nothing jumps sideways when the
 * page arrives. The spinner turns only without reduced motion.
 */
export function DeliveryLoading({ text }: { text: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-4 px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))]">
      <p
        role="status"
        className={`${CARD} text-mtogo-text-secondary flex items-center gap-2 p-4 text-base`}
      >
        <Spinner aria-hidden className="shrink-0 motion-safe:animate-spin" />
        {text}
      </p>
    </main>
  )
}
