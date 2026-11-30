import { normalizeRestaurantDescription } from "../../../workflows/restaurants/description"
import { DEMO_COVERS } from "../covers"
import { DEMO_DESCRIPTIONS, describeDemoDescriptions } from "../descriptions"
import { DEMO_WORLD_RESTAURANTS } from "../restaurants"

describe("demo descriptions", () => {
  it("describes every demo world Restaurant and every staging Restaurant with a cover", () => {
    const described = new Set(Object.keys(DEMO_DESCRIPTIONS))
    const names = [
      ...DEMO_WORLD_RESTAURANTS.map(({ name }) => name),
      ...DEMO_COVERS.map(({ restaurant }) => restaurant),
    ]
    expect(names.filter((name) => !described.has(name))).toEqual([])
  })

  it("keeps every text to the rule staff are held to: trimmed, one line, at most 160 characters", () => {
    for (const { da, en } of Object.values(DEMO_DESCRIPTIONS)) {
      expect(normalizeRestaurantDescription(da)).toBe(da)
      expect(normalizeRestaurantDescription(en)).toBe(en)
      expect(da).not.toBe(en)
    }
  })

  it("logs what was set, kept and missing, leaving out empty outcomes", () => {
    expect(
      describeDemoDescriptions({
        set: ["Bella Napoli"],
        kept: [],
        missing: ["Kaiyo Sushi", "Ramen Koji"],
      }),
    ).toBe(
      [
        "Demo descriptions:",
        "  set (1): Bella Napoli",
        "  not on this database (2): Kaiyo Sushi, Ramen Koji",
      ].join("\n"),
    )
  })
})
