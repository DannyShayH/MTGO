import { nextSorting } from "../use-table-state"

describe("nextSorting: every header click changes the order (#289)", () => {
  it.each([
    {
      current: { id: "points", desc: true },
      next: undefined,
      expected: { id: "points", desc: false },
      reason:
        "DT: the default column's click that would unsort turns it ascending",
    },
    {
      current: { id: "points", desc: false },
      next: undefined,
      expected: { id: "points", desc: true },
      reason: "DT: an ascending column that would unsort turns descending",
    },
    {
      current: { id: "points", desc: true },
      next: { id: "name", desc: false },
      expected: { id: "name", desc: false },
      reason: "EP: another column is taken as clicked",
    },
  ])("$reason", ({ current, next, expected }) => {
    expect(nextSorting(current, next)).toEqual(expected)
  })
})
