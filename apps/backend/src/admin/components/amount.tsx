import { formatAmount, formatRoundedAmount } from "../lib/statement-api"

/**
 * An amount in DKK (#330): the currency muted, so the figure and a minus
 * sign stand out and it still says it is money, and the parts never wrap
 * apart. It reads and copies as one text, "DKK 3,188.73"; an amount with
 * more decimals gives them all on hover.
 */
export function Amount({ value }: Readonly<{ value: string }>) {
  const text = formatRoundedAmount(value)
  const exact = formatAmount(value)
  // A minus sign and the currency come before the first digit.
  const sign = text.startsWith("\u2212") ? "\u2212" : ""
  const start = text.search(/\d/)
  return (
    <span
      className="whitespace-nowrap tabular-nums"
      title={exact === text ? undefined : exact}
    >
      {sign}
      <span className="text-ui-fg-muted font-normal">
        {text.slice(sign.length, start)}
      </span>
      {text.slice(start)}
    </span>
  )
}
