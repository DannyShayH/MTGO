import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  settleFailedFeedback,
  type OrderFeedbackRead,
  type SubmitFeedbackResult,
} from "../feedback-submission.ts"

const recorded = {
  feedback: {
    food_rating: 5,
    experience_rating: 4,
    agent_rating: 3,
    submitted_at: "2026-12-10T12:00:00.000Z",
  },
  can_submit: false,
  closes_at: null,
}
const open = {
  feedback: null,
  can_submit: true,
  closes_at: "2026-12-17T12:00:00.000Z",
}
const closed = { feedback: null, can_submit: false, closes_at: null }
const read = (
  feedback: typeof recorded | typeof open | typeof closed,
): OrderFeedbackRead => ({ state: "success", feedback })
const hidden: OrderFeedbackRead = { state: "hidden" }

const unknown: SubmitFeedbackResult = { ok: false, error: "unknown_error" }
const counted: SubmitFeedbackResult = { ok: true, feedback: recorded }

// | Status             | Recorded? | Can submit? | Result          | Read again? |
// | 400                | No        | Yes         | ratings invalid | Yes         |
// | 400                | No        | No          | window closed   | Yes         |
// | 400, 409, 5xx, none| Yes       | -           | recorded        | Yes         |
// | 409, 5xx, none     | No        | -           | unknown         | Yes         |
// | any of those       | hidden    | -           | unknown         | Yes         |
// | any other          | -         | -           | unknown         | No          |
const cases: {
  reason: string
  status: number | undefined
  answer: OrderFeedbackRead
  expected: SubmitFeedbackResult
  isReadAgain: boolean
}[] = [
  {
    reason: "DT: refused ratings while the window is open",
    status: 400,
    answer: read(open),
    expected: { ok: false, error: "feedback_ratings_invalid" },
    isReadAgain: true,
  },
  {
    reason: "DT: refused because the window closed",
    status: 400,
    answer: read(closed),
    expected: { ok: false, error: "feedback_window_closed" },
    isReadAgain: true,
  },
  {
    reason: "DT: refused, but an earlier submission counted",
    status: 400,
    answer: read(recorded),
    expected: counted,
    isReadAgain: true,
  },
  {
    reason: "DT: a repeat shows the recorded ratings",
    status: 409,
    answer: read(recorded),
    expected: counted,
    isReadAgain: true,
  },
  {
    reason: "DT: a conflict without recorded ratings",
    status: 409,
    answer: read(open),
    expected: unknown,
    isReadAgain: true,
  },
  {
    reason: "DT: a lost response whose submission counted",
    status: undefined,
    answer: read(recorded),
    expected: counted,
    isReadAgain: true,
  },
  {
    reason: "DT: a refusal whose read fails too",
    status: 400,
    answer: hidden,
    expected: unknown,
    isReadAgain: true,
  },
  {
    reason: "BVA: 500 is the first uncertain server error",
    status: 500,
    answer: read(recorded),
    expected: counted,
    isReadAgain: true,
  },
  {
    reason: "BVA: 499 is a certain refusal",
    status: 499,
    answer: read(recorded),
    expected: unknown,
    isReadAgain: false,
  },
  {
    reason: "EP: a signed-out Customer",
    status: 401,
    answer: read(recorded),
    expected: unknown,
    isReadAgain: false,
  },
]

describe("what a failed Feedback submission tells the Customer (#218, #219)", () => {
  for (const { reason, status, answer, expected, isReadAgain } of cases)
    it(reason, async () => {
      let reads = 0
      const result = await settleFailedFeedback(status, async () => {
        reads += 1
        return answer
      })
      assert.deepEqual(result, expected)
      assert.equal(reads, isReadAgain ? 1 : 0)
    })
})
