import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  confirmLine,
  initialLineState,
  quantityAfterAdd,
  takeBasketLine,
  withLineProp,
} from "../basket-line.ts"

const added = { lineId: "line_1", quantity: 1 }

describe("a dish's basket line on the menu (#203)", () => {
  it("EP: starts from the line the page rendered", () => {
    assert.deepEqual(initialLineState(added), {
      seen: added,
      lineId: "line_1",
      quantity: 1,
      isAhead: false,
    })
    assert.deepEqual(initialLineState(null), {
      seen: null,
      lineId: null,
      quantity: 0,
      isAhead: false,
    })
  })

  it("EP: a stale page that still shows no line keeps the line the server just confirmed", () => {
    // The tap confirmed the line before the revalidated page arrives.
    const confirmed = confirmLine(initialLineState(null), added)
    // The old page renders again with `line` still null: no return to the pill.
    const rerendered = withLineProp(confirmed, null)
    assert.equal(rerendered, confirmed)
    assert.equal(rerendered.lineId, "line_1")
  })

  it("EP: the refreshed page's line is taken once it arrives, without a change on screen", () => {
    const confirmed = confirmLine(initialLineState(null), added)
    const refreshed = withLineProp(confirmed, { ...added })
    assert.deepEqual(
      { lineId: refreshed.lineId, quantity: refreshed.quantity },
      { lineId: "line_1", quantity: 1 },
    )
    // And from then on the same line is no change.
    assert.equal(withLineProp(refreshed, { ...added }), refreshed)
  })

  it("EP: a late page from the add never undoes a step made after it", () => {
    // Add confirms 1, then + confirms 2 before the add's page arrives.
    let state = confirmLine(initialLineState(null), added)
    state = confirmLine(state, { lineId: "line_1", quantity: 2 })
    state = withLineProp(state, { lineId: "line_1", quantity: 1 })
    assert.equal(state.quantity, 2)
    // The page that holds the step catches up without a change on screen.
    state = withLineProp(state, { lineId: "line_1", quantity: 2 })
    assert.equal(state.quantity, 2)
    // From then on the page leads again.
    assert.equal(
      withLineProp(state, { lineId: "line_1", quantity: 5 }).quantity,
      5,
    )
  })

  it("EP: a line changed elsewhere (another tab, the basket page) still reaches the menu", () => {
    const shown = initialLineState(added)
    const changed = withLineProp(shown, { lineId: "line_1", quantity: 3 })
    assert.equal(changed.quantity, 3)
    assert.equal(withLineProp(changed, null).lineId, null)
  })

  it("EP: removing the line in the stepper goes back to the pill", () => {
    const removed = confirmLine(initialLineState(added), {
      lineId: null,
      quantity: 0,
    })
    assert.deepEqual(
      { lineId: removed.lineId, quantity: removed.quantity },
      { lineId: null, quantity: 0 },
    )
  })
})

// #266: a basket change no longer renders the menu again, so the dish's line
// comes from the basket that every change answers with.
describe("a dish's line from the basket after a change anywhere (#266)", () => {
  const eleven = { lineId: "line_1", quantity: 11 }

  it("EP: emptying the basket in the header basket brings back the pill", () => {
    // The dish was added and stepped up on the menu; the page never caught up.
    const stepped = confirmLine(initialLineState(null), eleven)
    const emptied = takeBasketLine(stepped, null)
    assert.deepEqual(
      { lineId: emptied.lineId, quantity: emptied.quantity },
      { lineId: null, quantity: 0 },
    )
  })

  it("EP: a quantity changed on the basket page reaches the menu", () => {
    const shown = initialLineState(eleven)
    const changed = takeBasketLine(shown, { lineId: "line_1", quantity: 4 })
    assert.equal(changed.quantity, 4)
  })

  it("EP: the old page line does not undo the basket's line", () => {
    const emptied = takeBasketLine(initialLineState(eleven), null)
    // The menu page still passes the line it rendered with.
    assert.equal(withLineProp(emptied, eleven), emptied)
  })

  it("BVA: the same line as shown is no change", () => {
    const shown = confirmLine(initialLineState(null), eleven)
    assert.equal(takeBasketLine(shown, { ...eleven }), shown)
  })
})

describe("taps on a dish's stepper while its add is on its way (#326)", () => {
  it("EP: two taps on plus during the add send three once the line exists", () => {
    assert.equal(quantityAfterAdd(1, 3), 3)
  })

  it("EP: no taps during the add send nothing more", () => {
    assert.equal(quantityAfterAdd(1, null), null)
  })

  it("BVA: tapping back to what the add saved sends nothing more", () => {
    assert.equal(quantityAfterAdd(1, 1), null)
  })

  it("BVA: removing the dish during the add removes the line once it exists", () => {
    assert.equal(quantityAfterAdd(1, 0), 0)
  })
})
