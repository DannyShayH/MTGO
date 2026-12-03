import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  DECLINED_ERROR,
  GENERIC_ERROR,
  settleAdyenSubmission,
  type AdyenSessionState,
  type AdyenSubmissionSteps,
} from "../adyen-submission.ts"
import type { CartRefusal } from "../cart-refusal"

/** What Next.js throws for the redirect to the Order's confirmation. */
class Redirect extends Error {}

const staleTime: CartRefusal = {
  error: { code: "requested_delivery_time_unavailable" },
}
const basketReview: CartRefusal = {
  error: { code: "basket_review_required", detail: "Margherita" },
}
const challenge = { type: "threeDS2", token: "t" }

/** Steps that answer as given and record whether the session was read again. */
const stepsOf = (answers: {
  update?: Error
  placed?: CartRefusal | Error
  session?: AdyenSessionState
}) => {
  const read = { again: false }
  const steps: AdyenSubmissionSteps = {
    updateSession: async () => {
      if (answers.update) throw answers.update
    },
    placeOrder: async () => {
      if (answers.placed instanceof Error) throw answers.placed
      return answers.placed
    },
    readSession: async () => {
      read.again = true
      return answers.session
    },
    // Like `unstable_rethrow`: only what Next.js handles is thrown again.
    rethrow: (error) => {
      if (error instanceof Redirect) throw error
    },
  }
  return { read, steps }
}

// | Rule | Placed? | Refusal code          | Session        | Result            | Read again? |
// | R1   | Yes     | -                     | -              | redirect thrown   | No          |
// | R2   | No      | requested time stale  | -              | refusal           | No          |
// | R3   | No      | other                 | pending        | generic error     | Yes         |
// | R4   | No      | none                  | requires_more  | Drop-in action    | Yes         |
// | R5   | No      | none                  | error          | declined error    | Yes         |
// | R6   | No      | session update failed | missing        | generic error     | Yes         |
const rules = [
  {
    reason: "DT R2: a refused requested delivery time is returned to recover",
    answers: { placed: staleTime },
    expected: { refusal: staleTime },
    readAgain: false,
  },
  {
    reason: "DT R3: another refusal reads as before, from the session",
    answers: { placed: basketReview, session: { status: "pending" } },
    expected: { error: GENERIC_ERROR },
    readAgain: true,
  },
  {
    reason: "DT R4: a 3D Secure challenge is handed to Drop-in",
    answers: {
      session: {
        status: "requires_more",
        data: { result_code: "ChallengeShopper", action: challenge },
      },
    },
    expected: { resultCode: "ChallengeShopper", action: challenge },
    readAgain: true,
  },
  {
    reason: "DT R5: a declined payment says so",
    answers: { session: { status: "error" } },
    expected: { error: DECLINED_ERROR },
    readAgain: true,
  },
  {
    reason: "DT R6: a failed session update is a generic error, not thrown",
    answers: { update: new Error("503") },
    expected: { error: GENERIC_ERROR },
    readAgain: true,
  },
]

describe("settleAdyenSubmission", () => {
  for (const { reason, answers, expected, readAgain } of rules) {
    it(reason, async () => {
      const { read, steps } = stepsOf(answers)
      assert.deepEqual(await settleAdyenSubmission(steps), expected)
      assert.equal(read.again, readAgain)
    })
  }

  it("DT R1: a placed Order's redirect is thrown, not returned", async () => {
    const { read, steps } = stepsOf({ placed: new Redirect() })
    await assert.rejects(settleAdyenSubmission(steps), Redirect)
    assert.equal(read.again, false)
  })
})
