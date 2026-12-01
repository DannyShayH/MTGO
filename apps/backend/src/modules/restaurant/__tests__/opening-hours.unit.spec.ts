import { validateOpeningHours } from "../opening-hours"

describe("opening hours", () => {
  it("accepts an empty week and periods that touch across midnight", () => {
    expect(validateOpeningHours([])).toEqual([])
    expect(
      validateOpeningHours([
        { weekday: 5, opens_at: 1020, closes_at: 120 },
        { weekday: 6, opens_at: 120, closes_at: 840 },
      ]),
    ).toEqual([])
  })

  it.each([
    { weekday: 0, valid: false, reason: "BVA: below weekday minimum" },
    { weekday: 1, valid: true, reason: "BVA: weekday minimum" },
    { weekday: 2, valid: true, reason: "BVA: above weekday minimum" },
    { weekday: 6, valid: true, reason: "BVA: below weekday maximum" },
    { weekday: 7, valid: true, reason: "BVA: weekday maximum" },
    { weekday: 8, valid: false, reason: "BVA: above weekday maximum" },
  ])("validates weekday: $reason", ({ weekday, valid }) => {
    expect(
      validateOpeningHours([{ weekday, opens_at: 600, closes_at: 900 }])
        .length === 0,
    ).toBe(valid)
  })

  it.each([
    { time: -1, valid: false, reason: "BVA: below time minimum" },
    { time: 0, valid: true, reason: "BVA: time minimum" },
    { time: 1, valid: false, reason: "BVA: above minimum, off step" },
    { time: 1424, valid: false, reason: "BVA: below last step" },
    { time: 1425, valid: true, reason: "BVA: last 15-minute step" },
    { time: 1426, valid: false, reason: "BVA: above last step" },
    { time: 1439, valid: false, reason: "BVA: upper minute limit, off step" },
    { time: 1440, valid: false, reason: "BVA: beyond day" },
  ])("validates both times: $reason", ({ time, valid }) => {
    for (const period of [
      { weekday: 1, opens_at: time, closes_at: 600 },
      { weekday: 1, opens_at: 600, closes_at: time },
    ]) {
      expect(validateOpeningHours([period]).length === 0).toBe(valid)
    }
  })

  it.each(
    (
      [
        [[{ weekday: 1, opens_at: 600, closes_at: 600 }], "equal_times"],
        [[{ weekday: 1, opens_at: 601, closes_at: 900 }], "invalid_time"],
        [[{ weekday: 8, opens_at: 600, closes_at: 900 }], "invalid_weekday"],
        [
          [
            { weekday: 1, opens_at: 660, closes_at: 900 },
            { weekday: 1, opens_at: 840, closes_at: 1320 },
          ],
          "overlap",
        ],
        [
          [
            { weekday: 5, opens_at: 1080, closes_at: 180 },
            { weekday: 6, opens_at: 120, closes_at: 840 },
          ],
          "overlap",
        ],
        [
          [
            { weekday: 7, opens_at: 1080, closes_at: 180 },
            { weekday: 1, opens_at: 120, closes_at: 840 },
          ],
          "overlap",
        ],
        [
          [
            { weekday: 1, opens_at: 0, closes_at: 60 },
            { weekday: 1, opens_at: 120, closes_at: 180 },
            { weekday: 1, opens_at: 240, closes_at: 300 },
          ],
          "too_many_periods",
        ],
      ] satisfies [Parameters<typeof validateOpeningHours>[0], string][]
    ).map(([periods, code]) => ({ periods, code, reason: `EP: ${code}` })),
  )(
    "rejects invalid weeks with a field location: $reason",
    ({ periods, code }) => {
      expect(validateOpeningHours(periods)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code,
            weekday: expect.any(Number),
            period: expect.any(Number),
          }),
        ]),
      )
    },
  )
})
