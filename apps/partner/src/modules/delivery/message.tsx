import { CARD } from "./copy"

/** One sentence in place of content; a failure is announced at once. */
export function Message({
  isAlert = false,
  children,
}: {
  isAlert?: boolean
  children: string
}) {
  return (
    <p
      role={isAlert ? "alert" : undefined}
      className={`${CARD} text-mtogo-text-secondary p-4 text-base`}
    >
      {children}
    </p>
  )
}
