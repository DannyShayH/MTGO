/** The progress facts the Order page's top card needs. */
type ProgressRead =
  | {
      state: "success"
      progress: {
        state: string
        delivery: { outcome: string | null } | null
      }
    }
  | { state: "not_found" | "failed" }

/**
 * What the Order page's top card says (#285): placed until the Order ends,
 * then delivered or cancelled, so a delivered Order no longer says the
 * Restaurant must accept it. Without progress it stays "placed", as before.
 */
export function orderConfirmationState(
  read: ProgressRead | undefined,
): "placed" | "delivered" | "cancelled" {
  if (read?.state !== "success") return "placed"
  const { progress } = read
  if (progress.delivery?.outcome === "delivered") return "delivered"
  if (
    progress.state === "cancelled" ||
    progress.delivery?.outcome === "cancelled" ||
    progress.delivery?.outcome === "failed"
  )
    return "cancelled"
  return "placed"
}
