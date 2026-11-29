import { ArrowUpRightMini, Directions } from "@medusajs/icons"
import { Button, clx } from "@medusajs/ui"
import { PRESSABLE, type DeliveryCopy } from "./copy"
import type { MapsApp } from "./route-links"

/**
 * One stop's Navigate control (#190, #270): a button that hands the route to
 * the phone's own maps app (`app`), and a quiet link to the other app. No
 * map provider, no key and no location reaches MTOGO; the pickup route
 * starts from wherever the phone is. The stop the agent heads to next is the
 * prominent one; the other stays compact. Only the current delivery renders
 * this, so only the responsible agent sees it.
 */
export function NavigateTo({
  stop,
  links,
  app,
  isNext,
  copy,
}: {
  stop: "pickup" | "customer"
  links: { google: string; apple: string }
  app: MapsApp
  /** The stop the agent heads to now: before pickup the Restaurant, then the Customer. */
  isNext: boolean
  copy: DeliveryCopy
}) {
  const other: MapsApp = app === "apple" ? "google" : "apple"
  const label = {
    pickup: {
      main: copy.navigateToPickup,
      apple: copy.routeToPickupApple,
      google: copy.routeToPickupGoogle,
    },
    customer: {
      main: copy.navigateToCustomer,
      apple: copy.routeToCustomerApple,
      google: copy.routeToCustomerGoogle,
    },
  }[stop]
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Button
        asChild
        size="large"
        variant="secondary"
        className={clx(
          "focus-visible:ring-mtogo-focus-ring h-auto min-h-11 whitespace-normal py-2 text-base focus-visible:ring-2 focus-visible:ring-offset-2",
          isNext &&
            "bg-mtogo-surface-selected text-mtogo-text-link ring-mtogo-action-primary font-semibold ring-1",
          PRESSABLE,
        )}
      >
        <a
          href={links[app]}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label[app]}
        >
          <Directions aria-hidden />
          <span>{isNext ? label.main : copy.navigate}</span>
        </a>
      </Button>
      <a
        href={links[other]}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label[other]}
        className={`text-mtogo-text-link focus-visible:ring-mtogo-focus-ring inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 ${PRESSABLE}`}
      >
        {other === "apple" ? copy.appleMaps : copy.googleMaps}
        <ArrowUpRightMini aria-hidden />
      </a>
    </div>
  )
}
