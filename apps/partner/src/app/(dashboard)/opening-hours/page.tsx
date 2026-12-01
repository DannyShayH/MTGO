import { notFound } from "next/navigation"
import { getMessages } from "@lib/i18n"
import { requireCurrentStaff } from "@lib/data/staff"
import { readOpeningHours } from "@lib/data/opening-hours"
import { OpeningHoursEditor } from "@modules/opening-hours/editor"

export default async function OpeningHoursPage() {
  const current = await requireCurrentStaff()
  if (!current.features?.opening_hours) notFound()
  const { locale } = await getMessages()
  const week = await readOpeningHours()
  if (!week) notFound()
  return <OpeningHoursEditor initial={week} locale={locale} />
}
