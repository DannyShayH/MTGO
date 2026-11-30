import {
  RESTAURANT_DESCRIPTION_MAX_LENGTH,
  normalizeRestaurantDescription,
  publicDescription,
} from "../description"

/** The stored text, or the refusal code when the text is refused. */
const outcomeOf = (text: string | null) => {
  try {
    return { stored: normalizeRestaurantDescription(text) }
  } catch (error) {
    return { refused: (error as Error).message }
  }
}

describe("normalizeRestaurantDescription", () => {
  it("holds descriptions to 160 characters", () => {
    expect(RESTAURANT_DESCRIPTION_MAX_LENGTH).toBe(160)
  })

  it.each([
    {
      text: "  Hjemmelavet pasta fra bunden.  ",
      outcome: { stored: "Hjemmelavet pasta fra bunden." },
      reason: "EP: a valid text is stored without the spaces around it",
    },
    {
      text: null,
      outcome: { stored: null },
      reason: "EP: no text clears the description",
    },
    {
      text: "",
      outcome: { stored: null },
      reason: "BVA: an empty text clears it, so no empty line is shown",
    },
    {
      text: "   ",
      outcome: { stored: null },
      reason: "EP: a blank text clears it",
    },
    {
      text: "a".repeat(159),
      outcome: { stored: "a".repeat(159) },
      reason: "BVA: 159 characters, one under the limit",
    },
    {
      text: "a".repeat(160),
      outcome: { stored: "a".repeat(160) },
      reason: "BVA: exactly 160 characters",
    },
    {
      text: "a".repeat(161),
      outcome: { refused: "restaurant_description_too_long" },
      reason: "BVA: 161 characters is refused, never cut",
    },
    {
      text: ` ${"a".repeat(160)} `,
      outcome: { stored: "a".repeat(160) },
      reason:
        "BVA: characters count after trimming, so surrounding spaces never push it over",
    },
    {
      text: "Pasta\nog pizza",
      outcome: { refused: "restaurant_description_invalid" },
      reason: "EP: a line break is refused, because it is one paragraph",
    },
  ])("$reason", ({ text, outcome }) => {
    expect(outcomeOf(text)).toEqual(outcome)
  })
})

describe("publicDescription", () => {
  it.each([
    {
      da: "Pasta fra bunden.",
      en: "Pasta from scratch.",
      shown: { da: "Pasta fra bunden.", en: "Pasta from scratch." },
      reason: "DT: both languages: each shows its own",
    },
    {
      da: "Pasta fra bunden.",
      en: null,
      shown: { da: "Pasta fra bunden.", en: "Pasta fra bunden." },
      reason:
        "DT: Danish only: the English page falls back to it, as dish names do",
    },
    {
      da: null,
      en: "Pasta from scratch.",
      shown: { da: "Pasta from scratch.", en: "Pasta from scratch." },
      reason: "DT: English only: the Danish page shows it too",
    },
    {
      da: null,
      en: null,
      shown: null,
      reason: "DT: neither: no description",
    },
  ])("$reason", ({ da, en, shown }) => {
    expect(publicDescription(da, en)).toEqual(shown)
  })
})
