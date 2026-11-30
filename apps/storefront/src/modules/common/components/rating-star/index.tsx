/**
 * A rating star: filled for a given rating, faint while a mouse previews one.
 * The Feedback form uses the large size, its read-only summary the small one,
 * and the Restaurant facts line (#284) the 16 px inline one.
 */
export function Star({
  fill,
  size = "large",
}: {
  fill: "filled" | "preview" | "empty"
  size?: "large" | "small" | "inline"
}) {
  const color = {
    filled: "text-mtogo-action-primary",
    preview: "text-mtogo-action-primary opacity-50",
    empty: "text-mtogo-border-control",
  }[fill]
  const dimensions = {
    large: "h-7 w-7",
    small: "h-5 w-5",
    inline: "h-4 w-4 shrink-0",
  }[size]
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`${dimensions} ${color} transition-[color,opacity] duration-150 ease-out-strong`}
      fill={fill === "empty" ? "none" : "currentColor"}
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinejoin="round"
    >
      <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9L12 3.5z" />
    </svg>
  )
}
