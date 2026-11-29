import { ArrowRightMini } from "@medusajs/icons"
import { Container, Heading, StatusBadge, Text, clx } from "@medusajs/ui"
import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { ATTENTION } from "../lib/attention-types"
import type { Operations } from "../lib/operations-api"

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`

/** The figure itself: a large count and what it counts. */
function Headline({ count, unit }: Readonly<{ count: number; unit: string }>) {
  return (
    <div className="flex items-baseline gap-x-1.5">
      <Text
        size="xlarge"
        leading="compact"
        weight="plus"
        className="tabular-nums"
      >
        {count}
      </Text>
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        {unit}
      </Text>
    </div>
  )
}

/** How urgent a card's work is, in words and colour (Medusa's header badge). */
type CardStatus = "action_red" | "action_orange" | "in_progress" | "clear"

const STATUS_BADGE: Record<
  CardStatus,
  { color: "red" | "orange" | "blue" | "green"; label: string }
> = {
  action_red: { color: "red", label: "Action needed" },
  action_orange: { color: "orange", label: "Action needed" },
  in_progress: { color: "blue", label: "In progress" },
  clear: { color: "green", label: "Clear" },
}

/** One row of a breakdown: its name and count, a zero greyed out. */
function CountRow({
  label,
  count,
  urgency,
  children,
}: Readonly<{
  label: string
  count: number
  /** Marks a non-zero count that needs an operator with a coloured dot. */
  urgency?: "red" | "orange"
  children?: ReactNode
}>) {
  return (
    <div className="flex flex-col gap-y-0.5">
      <div className="flex items-baseline justify-between gap-x-3">
        <dt>
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            {label}
          </Text>
        </dt>
        <dd>
          <Text
            size="small"
            leading="compact"
            weight="plus"
            className={clx(
              "tabular-nums",
              count === 0 && "text-ui-fg-muted font-normal",
            )}
          >
            {urgency && count > 0 && (
              <span
                aria-hidden
                className={clx(
                  "mb-px mr-1.5 inline-block size-1.5 rounded-full align-middle",
                  urgency === "red"
                    ? "bg-ui-tag-red-icon"
                    : "bg-ui-tag-orange-icon",
                )}
              />
            )}
            {count}
          </Text>
        </dd>
      </div>
      {children}
    </div>
  )
}

/** Where the operator acts on the records: the existing list, never a second one. */
function PageLink({
  to,
  children,
}: Readonly<{ to: string; children: string }>) {
  return (
    <div className="px-6 py-3">
      <Link
        to={to}
        className="txt-compact-small-plus text-ui-fg-interactive hover:text-ui-fg-interactive-hover focus-visible:shadow-borders-focus inline-flex items-center gap-x-1 rounded-sm outline-none transition-colors"
      >
        {children}
        <ArrowRightMini aria-hidden />
      </Link>
    </div>
  )
}

function FigureCard({
  id,
  title,
  description,
  status,
  headline,
  children,
  link,
}: Readonly<{
  id: string
  title: string
  description: string
  status: CardStatus
  /** The card's count, with the status badge beside it. */
  headline: ReactNode
  children: ReactNode
  link: ReactNode
}>) {
  const badge = STATUS_BADGE[status]
  return (
    <Container
      role="region"
      aria-labelledby={id}
      className="flex min-w-0 flex-col divide-y p-0"
    >
      <div className="flex flex-col gap-y-1 px-6 py-4">
        <Heading level="h3" id={id}>
          {title}
        </Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {description}
        </Text>
      </div>
      <div className="flex flex-1 flex-col gap-y-3 px-6 py-4">
        <div className="flex items-center justify-between gap-x-3">
          {headline}
          <StatusBadge color={badge.color} className="shrink-0">
            {badge.label}
          </StatusBadge>
        </div>
        {children}
      </div>
      {link}
    </Container>
  )
}

/** Waiting over ten minutes needs action; any other unassigned work is moving. */
const unassignedStatus = (total: number, waiting: number): CardStatus => {
  if (waiting > 0) return "action_orange"
  return total > 0 ? "in_progress" : "clear"
}

/** A failed refund needs an operator to retry it; a pending one is moving. */
const refundStatus = (refunds: { failed: number; pending: number }) => {
  if (refunds.failed > 0) return "action_red"
  return refunds.pending > 0 ? "in_progress" : "clear"
}

/**
 * Where work is waiting and where money is owed (#260), as counts only:
 * unassigned deliveries, deliveries needing attention by type and unresolved
 * Full refunds. Each links to the page that lists the records, using the
 * same definitions, so the numbers there and here always agree. Each card
 * states its urgency in words beside its count (Medusa's status badge): failed
 * refunds red, waiting or outstanding work orange, work moving blue, none
 * green, and a dot marks the counts that need an operator.
 */
export function WorkWaitingFigures({
  figures,
}: Readonly<{ figures: Operations }>) {
  const { unassigned_deliveries: unassigned, attention, full_refunds } = figures
  const waiting = unassigned.waiting_over_ten_minutes
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <FigureCard
        id="operations-unassigned"
        title="Unassigned deliveries"
        description="Open Orders with no Delivery agent yet."
        status={unassignedStatus(unassigned.total, waiting)}
        headline={<Headline count={unassigned.total} unit="unassigned" />}
        link={<PageLink to="/deliveries">View unclaimed deliveries</PageLink>}
      >
        <dl className="flex flex-col gap-y-2">
          <CountRow
            label="Waiting over 10 minutes"
            count={waiting}
            urgency="orange"
          />
        </dl>
      </FigureCard>

      <FigureCard
        id="operations-attention"
        title="Deliveries needing attention"
        description="Raised and not yet resolved, by type."
        status={attention.total > 0 ? "action_orange" : "clear"}
        headline={<Headline count={attention.total} unit="outstanding" />}
        link={
          <PageLink to="/deliveries">View attention on Deliveries</PageLink>
        }
      >
        <dl className="flex flex-col gap-y-2">
          {attention.types.map((item) => (
            <CountRow
              key={item.type}
              label={ATTENTION[item.type].label}
              count={item.count}
              urgency="orange"
            >
              {item.type === "unassigned" &&
                item.waiting_unassigned_orders > 0 && (
                  <Text
                    size="xsmall"
                    leading="compact"
                    className="text-ui-fg-muted"
                  >
                    {`Same ${plural(item.waiting_unassigned_orders, "Order", "Orders")} as the unassigned deliveries waiting over 10 minutes`}
                  </Text>
                )}
            </CountRow>
          ))}
        </dl>
      </FigureCard>

      <FigureCard
        id="operations-full-refunds"
        title="Unresolved Full refunds"
        description="Owed to Customers and not yet refunded."
        status={refundStatus(full_refunds)}
        headline={<Headline count={full_refunds.total} unit="unresolved" />}
        link={<PageLink to="/refunds">View refunds</PageLink>}
      >
        <dl className="flex flex-col gap-y-2">
          <CountRow label="Failed" count={full_refunds.failed} urgency="red" />
          <CountRow label="Pending" count={full_refunds.pending} />
        </dl>
      </FigureCard>
    </div>
  )
}
