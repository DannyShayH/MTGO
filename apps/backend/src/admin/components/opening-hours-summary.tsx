import { Text } from "@medusajs/ui"
import { openingHoursWeek, type OpeningHoursPeriod } from "../lib/opening-hours"

/**
 * The week's opening hours, read-only (#276). Staff set them in the partner
 * app; operators cannot edit them or open and close the Restaurant.
 */
export const OpeningHoursSummary = ({
  periods,
}: {
  periods: OpeningHoursPeriod[]
}) => (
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
          {openingHoursWeek(periods).map(({ day, hours }) => (
            <div key={day} className="contents">
              <dt className="txt-small text-ui-fg-subtle">{day}</dt>
              <dd className="txt-small text-ui-fg-base">{hours}</dd>
            </div>
          ))}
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
