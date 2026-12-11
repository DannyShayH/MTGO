/** A field of a parsed response body, or undefined when the body has none. */
export const bodyField = (body: unknown, name: string): unknown =>
  body && typeof body === "object" && name in body
    ? (body as Record<string, unknown>)[name]
    : undefined
