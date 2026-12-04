/**
 * Whether text is shaped like an email address: one "@" with text before it,
 * and a domain with a dot that has text on both sides. No whitespace.
 * Checked without a regular expression, whose backtracking would grow
 * super-linearly with the length of the text (#325).
 */
export function isEmailAddress(value: string) {
  const at = value.indexOf("@")
  if (at < 1 || at !== value.lastIndexOf("@") || /\s/.test(value)) return false
  const domain = value.slice(at + 1)
  const dot = domain.indexOf(".", 1)
  return dot !== -1 && dot < domain.length - 1
}
