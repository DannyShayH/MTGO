/**
 * A count with the locale's thousands separator (#268): "1.494" in Danish,
 * "1,494" in English. The charts and their tables both use it, so a number
 * reads the same in the picture and in the table under it.
 */
export const formatCount = (count: number, locale = "en-GB") =>
  new Intl.NumberFormat(locale).format(count)
