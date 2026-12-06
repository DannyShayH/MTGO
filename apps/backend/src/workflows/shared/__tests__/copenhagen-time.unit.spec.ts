import { copenhagenParts, copenhagenUtcOffset } from "../copenhagen-time"

const REFERENCE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
})

/** The wall clock the time zone data gives, formatted afresh. */
const reference = (instant: Date) =>
  Object.fromEntries(
    REFERENCE.formatToParts(instant)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value }) => [type, Number(value)]),
  )

describe("copenhagenParts", () => {
  it.each([
    { from: "2026-03-28T12:00:00Z", reason: "the clocks go forward" },
    { from: "2026-10-24T12:00:00Z", reason: "the clocks go back" },
    { from: "2026-12-31T12:00:00Z", reason: "the year changes" },
    { from: "2028-02-28T12:00:00Z", reason: "a leap day" },
    { from: "1969-12-31T12:00:00Z", reason: "before the epoch" },
  ])("matches the time zone data every 20 minutes when $reason", ({ from }) => {
    const start = Date.parse(from)
    for (let step = 0; step < 3 * 36; step++) {
      // Off the minute, so a second and a part of one are covered.
      const instant = new Date(start + step * 20 * 60 * 1000 + 59_999)
      expect(copenhagenParts(instant)).toEqual(reference(instant))
    }
  })

  it("changes offset exactly on the hour, read in either order", () => {
    const after = new Date("2026-03-29T01:00:00.000Z")
    const before = new Date("2026-03-29T00:59:59.999Z")
    expect(copenhagenUtcOffset(after)).toBe("+02:00")
    expect(copenhagenUtcOffset(before)).toBe("+01:00")
    expect(copenhagenUtcOffset(after)).toBe("+02:00")
  })

  it("keeps answering correctly after more hours than it remembers", () => {
    const start = Date.parse("2026-01-01T00:00:00Z")
    for (let hour = 0; hour < 10_050; hour++)
      copenhagenParts(new Date(start + hour * 60 * 60 * 1000))
    const instant = new Date("2026-07-01T10:15:30Z")
    expect(copenhagenParts(instant)).toEqual(reference(instant))
  })

  it("refuses an invalid date", () => {
    expect(() => copenhagenParts(new Date("not a date"))).toThrow(RangeError)
  })
})
