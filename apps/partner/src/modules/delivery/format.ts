import type { Locale } from "@dtc/i18n"

/** A date and time in Copenhagen, in the viewer's language. */
export const dateTimeFormatter = (locale: Locale) => {
  const format = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    timeZone: "Europe/Copenhagen",
    dateStyle: "medium",
    timeStyle: "short",
  })
  return (value: string) => format.format(new Date(value))
}

/** A time of day in Copenhagen, in the viewer's language. */
export const timeFormatter = (locale: Locale) => {
  const format = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    timeZone: "Europe/Copenhagen",
    timeStyle: "short",
  })
  return (value: string) => format.format(new Date(value))
}

/** A `YYYY-MM` Bonus month by name, in the viewer's language, capitalized as a heading. */
export const monthFormatter = (locale: Locale) => {
  const format = new Intl.DateTimeFormat(locale === "da" ? "da-DK" : "en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  })
  return (month: string) => {
    const name = format.format(new Date(`${month}-01T00:00:00Z`))
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
  }
}
