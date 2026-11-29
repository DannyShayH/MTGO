import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { settleAction } from "../action-settle.ts"

const uncertain = { status: "uncertain" } as const

/** What the Next.js router rejects an action's promise with after a server redirect. */
const redirected = () =>
  Object.assign(new Error("NEXT_REDIRECT"), {
    digest: "NEXT_REDIRECT;push;/delivery#current;303;",
  })

describe("Settling a Delivery agent action (#270)", () => {
  it("passes the server's answer through", async () => {
    assert.deepEqual(
      await settleAction(Promise.resolve({ status: "refused" }), uncertain),
      { status: "refused" },
    )
  })

  it("reads a server redirect as navigating, never as an unknown outcome", async () => {
    assert.deepEqual(
      await settleAction(Promise.reject(redirected()), uncertain),
      { status: "navigating" },
    )
  })

  it("reads a lost answer as uncertain", async () => {
    assert.deepEqual(
      await settleAction(
        Promise.reject(new TypeError("Failed to fetch")),
        uncertain,
      ),
      uncertain,
    )
  })
})
