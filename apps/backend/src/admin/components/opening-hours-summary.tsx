import { Badge, Text, clx } from "@medusajs/ui"
import {
  copenhagenWeekday,
  openingHoursWeek,
  type OpeningHoursPeriod,
} from "../lib/opening-hours"

/**
 * The week's opening hours, read-only (#276). Staff set them in the partner
 * app; operators cannot edit them or open and close the Restaurant. Today's
 * row, in Copenhagen, is marked "Today".
 */
export const OpeningHoursSummary = ({
  periods,
}: {
  periods: OpeningHoursPeriod[]
}) => {
  const today = copenhagenWeekday(new Date())
  return (
    <div className="flex flex-col gap-2">
      <Text size="small" weight="plus" leading="compact">
        Opening hours
      </Text>
      {periods.length ? (
        <>
          <dl
            aria-label="Opening hours"
            className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1"
          >
            {openingHoursWeek(periods).map(({ day, hours }, index) => {
              const isToday = index + 1 === today
              return (
                <div key={day} className="contents">
                  <dt
                    className={clx(
                      "txt-small flex items-center gap-2",
                      isToday
                        ? "text-ui-fg-base txt-small-plus"
                        : "text-ui-fg-subtle",
                    )}
                  >
                    {day}
                    {isToday && <Badge size="2xsmall">Today</Badge>}
                  </dt>
                  <dd
                    className={clx(
                      "txt-small text-ui-fg-base",
                      isToday && "txt-small-plus",
                    )}
                  >
                    {hours}
                  </dd>
                </div>
              )
            })}
          </dl>
          <Text size="xsmall" className="text-ui-fg-muted">
            Copenhagen time. Staff set these hours in the partner app.
          </Text>
        </>
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          No opening hours. Staff open and close the Restaurant by hand.
        </Text>
      )}
    </div>
  )
}
