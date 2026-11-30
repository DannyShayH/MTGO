type Group = Record<string, unknown>
type Distribution = Record<"1" | "2" | "3" | "4" | "5", number>

/**
 * One rating's average (one decimal), count and 1-5 distribution over grouped
 * `count` rows. No Feedback gives a `null` average: unrated is never zero
 * (ADR-0010).
 */
export function ratingSummary(groups: Group[], rating: string) {
  const distribution: Distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let total = 0
  let count = 0
  for (const group of groups) {
    const value = Number(group[rating])
    const n = Number(group.count)
    distribution[String(value) as keyof Distribution] += n
    count += n
    total += value * n
  }
  return {
    average: count ? Math.round((total / count) * 10) / 10 : null,
    count,
    distribution,
  }
}
