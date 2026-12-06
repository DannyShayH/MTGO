export type BasketLine = { lineId: string; quantity: number }

/** A line as the server confirmed it; no line once the quantity is 0. */
export type ConfirmedLine = { lineId: string | null; quantity: number }

/**
 * A dish's basket control state on the menu (#203). `seen` is the last
 * `line` the page passed in; `lineId`/`quantity` are what the server last
 * confirmed, which is what the control shows. `isAhead` is true while that
 * confirmation has not reached the page yet.
 */
export type LineState = ConfirmedLine & {
  seen: BasketLine | null
  isAhead: boolean
}

const sameLine = (a: ConfirmedLine | null, b: ConfirmedLine | null) =>
  (a?.quantity ? a.lineId : null) === (b?.quantity ? b.lineId : null) &&
  (a?.quantity ?? 0) === (b?.quantity ?? 0)

export const initialLineState = (line: BasketLine | null): LineState => ({
  seen: line,
  lineId: line?.lineId ?? null,
  quantity: line?.quantity ?? 0,
  isAhead: false,
})

/**
 * Takes the page's `line` only when it changed since the last render, and,
 * while a confirmation is ahead of the page, only once the page catches up
 * with it. After an add the page keeps passing its old `null`, and a step
 * made right after the add meets a page that still shows the add's quantity;
 * taking either would put the "Add" pill or the old count back for a moment
 * (the flicker in #203). Returns the same state when nothing changes, so a
 * render can compare by identity.
 */
export function withLineProp(
  state: LineState,
  line: BasketLine | null,
): LineState {
  if (sameLine(state.seen, line)) return state
  if (state.isAhead && !sameLine(state, line)) return { ...state, seen: line }
  return initialLineState(line)
}

/** What the server just confirmed; the page's `line` catches up later. */
export const confirmLine = (
  state: LineState,
  next: ConfirmedLine,
): LineState => ({
  seen: state.seen,
  lineId: next.quantity > 0 ? next.lineId : null,
  quantity: next.quantity,
  isAhead: true,
})

/**
 * The dish's line in the basket after a change made anywhere: on the menu,
 * in the header basket, on the basket page or by a switch of Restaurant
 * (#266). A basket change no longer renders the menu again, so this, not the
 * page's `line`, keeps the control right. The basket comes from the server
 * after the latest change, so it is taken as it is; the page's older `line`
 * is then ignored until the page itself changes it.
 */
export const takeBasketLine = (
  state: LineState,
  line: BasketLine | null,
): LineState =>
  sameLine(state, line)
    ? state
    : {
        seen: state.seen,
        lineId: line?.quantity ? line.lineId : null,
        quantity: line?.quantity ?? 0,
        isAhead: true,
      }

/**
 * The quantity to send once a line being added exists (#326): the one the
 * Customer tapped to meanwhile, or null when there is nothing more to send.
 * Taps made while the add is on its way are kept, never dropped, and only
 * their result is sent, as for quick taps on a saved line.
 */
export const quantityAfterAdd = (
  saved: number,
  wanted: number | null,
): number | null => (wanted === null || wanted === saved ? null : wanted)
