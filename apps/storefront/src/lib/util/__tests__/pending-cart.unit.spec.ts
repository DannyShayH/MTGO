import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  NO_PENDING,
  applyCartChange,
  cartLoaded,
  loadToken,
  removedLines,
  withPending,
  type PendingCart,
} from "../pending-cart.ts"

const one = { count: 1, total: 95 }
const loaded = { count: 2, total: 190 }

const begin = (state: PendingCart, id: string, delta = one) =>
  applyCartChange(state, { type: "begin", id, delta })

describe("basket counts at the tap (#203)", () => {
  it("EP: a tapped dish counts at once, before the server answers", () => {
    assert.deepEqual(withPending(loaded, begin(NO_PENDING, "a")), {
      count: 3,
      total: 285,
    })
  })

  it("EP: a failed add takes its count back", () => {
    const failed = applyCartChange(begin(NO_PENDING, "a"), {
      type: "fail",
      id: "a",
    })
    assert.deepEqual(withPending(loaded, failed), loaded)
  })

  it("EP: a confirmed add keeps counting until a cart read made after it arrives", () => {
    const settled = applyCartChange(begin(NO_PENDING, "a"), {
      type: "settle",
      id: "a",
    })
    assert.deepEqual(withPending(loaded, settled).count, 3)
    const token = loadToken(settled)
    // The new cart already holds the line, so the pending count goes.
    assert.deepEqual(
      withPending({ count: 3, total: 285 }, cartLoaded(settled, token)),
      {
        count: 3,
        total: 285,
      },
    )
  })

  it("BVA: a cart read that comes back before the server confirmed never drops the count", () => {
    const pending = begin(NO_PENDING, "a")
    // A read queued before the add's action (while the basket opens) does
    // not hold the line yet, and comes back first.
    const early = cartLoaded(pending, loadToken(pending))
    assert.equal(withPending(loaded, early).count, 3)
  })

  // #266: Next.js sends server actions one at a time, in order, and the cart
  // read is one of them. A read started after B was tapped waits behind B's
  // add, so it holds B too; counting B again made the badge jump 4, 7, 6, 5, 4.
  it("EP: a read after the first of quick adds holds every add tapped before it", () => {
    let state = begin(begin(NO_PENDING, "a"), "b")
    state = applyCartChange(state, { type: "settle", id: "a" })
    const afterA = loadToken(state)
    state = applyCartChange(state, { type: "settle", id: "b" })
    state = cartLoaded(state, afterA)
    assert.equal(withPending({ count: 4, total: 380 }, state).count, 4)
  })

  it("BVA: an add tapped after the read started still counts when it comes back", () => {
    let state = applyCartChange(begin(NO_PENDING, "a"), {
      type: "settle",
      id: "a",
    })
    const afterA = loadToken(state)
    state = begin(state, "b")
    state = cartLoaded(state, afterA)
    assert.equal(withPending({ count: 3, total: 285 }, state).count, 4)
  })

  it("BVA: a removal never shows fewer than zero items", () => {
    const removing = begin(NO_PENDING, "a", { count: -3, total: -285 })
    assert.deepEqual(withPending({ count: 1, total: 95 }, removing), {
      count: 0,
      total: 0,
    })
  })

  it("EP: totals add up in øre, so kroner never pick up floating point dust", () => {
    const state = begin(NO_PENDING, "a", { count: 1, total: 0.1 })
    assert.equal(withPending({ count: 1, total: 0.2 }, state).total, 0.3)
  })

  it("EP: an unknown change leaves the state alone", () => {
    assert.equal(
      applyCartChange(NO_PENDING, { type: "settle", id: "missing" }),
      NO_PENDING,
    )
  })
})

describe("removing a dish at the tap (#252)", () => {
  const remove = (state: PendingCart) =>
    applyCartChange(state, {
      type: "begin",
      id: "r",
      delta: { count: -2, total: -190 },
      removesLine: "line_1",
    })

  it("EP: the tapped line is hidden and leaves the count and total at once", () => {
    const state = remove(NO_PENDING)
    assert.deepEqual([...removedLines(state)], ["line_1"])
    assert.deepEqual(withPending({ count: 3, total: 285 }, state), {
      count: 1,
      total: 95,
    })
  })

  it("EP: a refused removal puts the line, count and total back", () => {
    const failed = applyCartChange(remove(NO_PENDING), {
      type: "fail",
      id: "r",
    })
    assert.equal(removedLines(failed).size, 0)
    assert.deepEqual(withPending(loaded, failed), loaded)
  })

  it("BVA: a confirmed removal stays hidden until a cart read made after the tap arrives", () => {
    const settled = applyCartChange(remove(NO_PENDING), {
      type: "settle",
      id: "r",
    })
    // A read started before the tap may still hold the line (#266).
    const early = cartLoaded(settled, loadToken(NO_PENDING))
    assert.deepEqual([...removedLines(early)], ["line_1"])
    assert.equal(removedLines(cartLoaded(settled, loadToken(settled))).size, 0)
  })

  it("EP: a quantity change hides no line", () => {
    assert.equal(removedLines(begin(NO_PENDING, "a")).size, 0)
  })
})
