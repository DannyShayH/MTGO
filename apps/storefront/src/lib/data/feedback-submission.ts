import type { CustomerFeedbackErrorCode } from "@dtc/i18n"
import type { FeedbackRatings } from "../util/feedback-ratings"

/** The owning Customer's Feedback state on an Order (#218). */
export type OrderFeedback = {
  feedback: (FeedbackRatings & { submitted_at: string }) | null
  can_submit: boolean
  /** When the 168-hour window ends while Feedback can be given; else null. */
  closes_at: string | null
}

/**
 * The Feedback read, or `hidden` when the page shows no Feedback section:
 * the Customer may not rate the Order (the backend answers 401 or 404 for
 * a signed-out Customer or another Customer's Order), or it could not be
 * read. Feedback is additional to the Order, so
 * a failure never blocks the page; it is logged.
 */
export type OrderFeedbackRead =
  { state: "success"; feedback: OrderFeedback } | { state: "hidden" }

export type SubmitFeedbackResult =
  | { ok: true; feedback: OrderFeedback }
  | { ok: false; error: CustomerFeedbackErrorCode }

const UNKNOWN: SubmitFeedbackResult = { ok: false, error: "unknown_error" }

/**
 * Whether the recorded Feedback must be read after this failure: the first
 * submission may have counted, and a refusal is told apart by the Order's
 * state.
 */
const needsRecordedFeedback = (status: number | undefined): boolean =>
  status === undefined || status === 400 || status === 409 || status >= 500

/** The answer to a Feedback submission that failed with `status` (#218, #219). */
export async function settleFailedFeedback(
  status: number | undefined,
  readFeedback: () => Promise<OrderFeedbackRead>,
): Promise<SubmitFeedbackResult> {
  if (!needsRecordedFeedback(status)) return UNKNOWN
  const read = await readFeedback()
  if (read.state !== "success") return UNKNOWN
  if (read.feedback.feedback) return { ok: true, feedback: read.feedback }
  if (status !== 400) return UNKNOWN
  return {
    ok: false,
    error: read.feedback.can_submit
      ? "feedback_ratings_invalid"
      : "feedback_window_closed",
  }
}
