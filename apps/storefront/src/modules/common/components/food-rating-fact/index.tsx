import { foodRatingFacts, type Locale, type PublicFoodRating } from "@dtc/i18n"
import { Star } from "@modules/common/components/rating-star"

/**
 * The rating in a Restaurant's facts line (#284): a star, the average and,
 * on the menu, how many rated it, or "New on MTOGO" below 10 ratings. Screen
 * readers hear one phrase with the exact count instead of the symbols.
 */
export function FoodRatingFact({
  rating,
  locale,
  showCount = true,
}: {
  rating: PublicFoodRating
  locale: Locale
  /** The homepage card shows only the average; the menu adds the count. */
  showCount?: boolean
}) {
  const facts = foodRatingFacts(rating, locale)
  if (facts.kind === "new")
    return <span data-testid="food-rating-new">{facts.text}</span>
  return (
    <span className="inline-flex items-center gap-1" data-testid="food-rating">
      <span className="sr-only">{facts.label}</span>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        <Star fill="filled" size="inline" />
        <span className="font-semibold tabular-nums text-mtogo-text-primary">
          {facts.average}
        </span>
        {showCount && <span className="tabular-nums">({facts.count})</span>}
      </span>
    </span>
  )
}
