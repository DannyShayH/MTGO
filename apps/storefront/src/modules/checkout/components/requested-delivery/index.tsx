"use client"
import { SCHEDULED_DELIVERY_TEXT, type Locale } from "@dtc/i18n"
import { ChevronUpDown } from "@medusajs/icons"
import { clx } from "@modules/common/components/ui"
import { useState } from "react"

type Timing = "asap" | "later"

/**
 * The requested delivery choice of the delivery-details step: as soon as
 * possible or a time later today. The two ways are plain radios, so the
 * default is visible and one tap away; the list of offered times appears only
 * once the Customer asks for a later time. As soon as possible sends no
 * `requested_delivery_at`, which the address action reads as none.
 */
export default function RequestedDelivery({
  locale,
  deliveryTimes,
  selected,
  describedBy,
}: {
  locale: Locale
  deliveryTimes: { at: string; label: string }[]
  /** The offered time to preselect, or "" for as soon as possible */
  selected: string
  describedBy?: string
}) {
  const text = SCHEDULED_DELIVERY_TEXT[locale]
  const [timing, setTiming] = useState<Timing>(selected ? "later" : "asap")
  const options: { value: Timing; label: string; hint: string }[] = [
    { value: "asap", label: text.asap, hint: text.asapHint },
    { value: "later", label: text.later, hint: text.laterHint },
  ]

  return (
    <fieldset
      className="mt-6 flex flex-col gap-3"
      aria-describedby={describedBy}
      data-testid="requested-delivery"
    >
      <legend className="mb-3 font-semibold text-mtogo-text-primary">
        {text.label}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={clx(
              "flex min-h-12 cursor-pointer items-start gap-3 rounded-card border p-4 transition-[background-color,border-color,box-shadow] duration-150 ease-out",
              "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-mtogo-focus-ring has-[input:focus-visible]:ring-offset-2",
              timing === option.value
                ? "border-mtogo-action-primary bg-mtogo-surface-selected shadow-[inset_0_0_0_1px] shadow-mtogo-action-primary"
                : "border-mtogo-border-subtle [@media(hover:hover)_and_(pointer:fine)]:hover:bg-ui-bg-field-hover",
            )}
          >
            <input
              type="radio"
              name="requested_delivery_timing"
              value={option.value}
              checked={timing === option.value}
              onChange={() => setTiming(option.value)}
              className="mt-0.5 size-4 shrink-0 accent-mtogo-action-primary focus-visible:outline-none"
              data-testid={`requested-delivery-${option.value}`}
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold text-mtogo-text-primary">
                {option.label}
              </span>
              <span className="break-words text-sm text-mtogo-text-secondary">
                {option.hint}
              </span>
            </span>
          </label>
        ))}
      </div>
      {timing === "later" && (
        <label className="flex flex-col gap-2 motion-safe:animate-fade-up">
          <span className="text-sm text-mtogo-text-secondary">
            {text.timeLabel}
          </span>
          <span className="relative flex items-center rounded-md border border-ui-border-base bg-ui-bg-subtle [@media(hover:hover)_and_(pointer:fine)]:hover:bg-ui-bg-field-hover has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-mtogo-focus-ring has-[select:focus-visible]:ring-offset-2">
            <select
              name="requested_delivery_at"
              defaultValue={selected || deliveryTimes[0]?.at}
              className="min-h-12 flex-1 appearance-none bg-transparent pl-4 pr-10 text-base-regular outline-none"
              data-testid="requested-delivery-time"
            >
              {deliveryTimes.map((time) => (
                <option key={time.at} value={time.at}>
                  {time.label}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center">
              <ChevronUpDown aria-hidden="true" />
            </span>
          </span>
        </label>
      )}
    </fieldset>
  )
}
