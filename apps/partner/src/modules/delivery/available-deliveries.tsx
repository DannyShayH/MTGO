import { randomUUID } from "node:crypto"
import Link from "next/link"
import type { Locale } from "@dtc/i18n"
import type {
  AvailableDelivery,
  CurrentDelivery,
} from "@lib/data/delivery-agent"
import { AvailableCard } from "./available-card"
import { CLAIM_HINT_ID, PRESSABLE, type DeliveryCopy } from "./copy"
import { AvailableList } from "./location-sharing"
import { Message } from "./message"
import { claimNotice } from "./workspace"

const PAGER_LINK = `text-mtogo-text-link focus-visible:ring-mtogo-focus-ring flex min-h-11 items-center rounded-md px-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 ${PRESSABLE}`

export type AvailablePage = {
  deliveries: AvailableDelivery[]
  has_more: boolean
  server_time: string
}

/** The work the agent may claim in the chosen towns, one page at a time. */
export function AvailableDeliveries({
  available,
  current,
  page,
  towns,
  copy,
  locale,
  formatTime,
}: {
  /** Null when the list could not be read. */
  available: AvailablePage | null
  /** Null without a current delivery, undefined when the read failed. */
  current: CurrentDelivery | null | undefined
  page: number
  /** Town names by postal code. */
  towns: ReadonlyMap<string, string | null>
  copy: DeliveryCopy
  locale: Locale
  formatTime: (value: string) => string
}) {
  if (!available) return <Message isAlert>{copy.loadFailed}</Message>
  const { deliveries, has_more, server_time } = available
  return (
    <>
      <ClaimNotice
        notice={claimNotice(current, deliveries.length)}
        copy={copy}
      />
      {deliveries.length > 0 ? (
        <AvailableList
          items={deliveries.map((item) => ({
            order_id: item.order_id,
            node: (
              <AvailableCard
                delivery={item}
                town={towns.get(item.destination_postal_code) ?? null}
                serverTime={server_time}
                copy={copy}
                locale={locale}
                formatTime={formatTime}
                retryIdentity={current === null ? randomUUID() : undefined}
              />
            ),
          }))}
        />
      ) : (
        <Message>{copy.empty}</Message>
      )}
      <Pager page={page} hasMore={has_more} copy={copy} />
    </>
  )
}

function ClaimNotice({
  notice,
  copy,
}: {
  notice: ReturnType<typeof claimNotice>
  copy: DeliveryCopy
}) {
  if (notice === null) return null
  const isHint = notice === "hint"
  return (
    <p
      id={isHint ? CLAIM_HINT_ID : undefined}
      className="text-mtogo-text-secondary text-sm"
    >
      {isHint ? copy.claimHint : copy.busy}
    </p>
  )
}

function Pager({
  page,
  hasMore,
  copy,
}: {
  page: number
  hasMore: boolean
  copy: DeliveryCopy
}) {
  if (page === 1 && !hasMore) return null
  return (
    <nav className="flex justify-between gap-4" aria-label={copy.available}>
      {page > 1 && (
        <Link
          prefetch={false}
          href={`/delivery?page=${page - 1}`}
          className={PAGER_LINK}
        >
          {copy.previous}
        </Link>
      )}
      {hasMore && (
        <Link
          prefetch={false}
          href={`/delivery?page=${page + 1}`}
          className={`${PAGER_LINK} ml-auto`}
        >
          {copy.next}
        </Link>
      )}
    </nav>
  )
}
