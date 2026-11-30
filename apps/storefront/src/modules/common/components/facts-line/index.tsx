import { Fragment, type ReactNode } from "react"

/**
 * Short facts about a Restaurant on one line, separated by middle dots and
 * wrapping on a narrow phone (#284). The dots are decoration, so screen
 * readers skip them.
 */
export function FactsLine({
  items,
  className,
  ...props
}: {
  items: { key: string; content: ReactNode }[]
  className?: string
} & React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={`flex flex-wrap items-center gap-x-2 text-base leading-6 text-mtogo-text-secondary ${className ?? ""}`}
      {...props}
    >
      {items.map(({ key, content }, index) => (
        <Fragment key={key}>
          {index > 0 && <span aria-hidden="true">·</span>}
          <span className="inline-flex items-center">{content}</span>
        </Fragment>
      ))}
    </p>
  )
}
