import { clx } from "@modules/common/components/ui"
import { restaurantGridColumns } from "@modules/restaurants/components/restaurant-grid/columns"

const pulse = "animate-pulse motion-reduce:animate-none"

/**
 * Which skeleton cards show at each width: the real grid's first screen, so
 * nothing jumps when the list arrives (#278). One column shows two cards,
 * two columns four, three columns six and the widest grid three rows of four.
 */
const shownAt = (index: number) =>
  index < 2
    ? undefined
    : index < 4
      ? "hidden xsmall:flex"
      : index < 6
        ? "hidden small:flex"
        : "hidden medium:flex"

/** The homepage's shapes while the Restaurants load; the language is not known yet, so no text. */
export default function Loading() {
  return (
    <div className="bg-mtogo-surface-page" aria-busy="true">
      <div className="bg-mtogo-action-primary">
        <div className="content-container flex max-w-3xl flex-col gap-3 pb-3 pt-4 xsmall:gap-4 xsmall:pb-4 xsmall:pt-6 small:pb-6 small:pt-10">
          <div
            className={clx(
              "h-7 w-3/4 rounded-card bg-mtogo-action-primary-hover xsmall:h-8 small:h-10",
              pulse,
            )}
          />
          <div
            className={clx(
              "h-6 w-1/2 rounded-card bg-mtogo-action-primary-hover xsmall:h-7",
              pulse,
            )}
          />
          <div className="flex flex-col gap-3 xsmall:flex-row">
            <div
              className={clx(
                "h-12 flex-1 rounded-md bg-mtogo-action-primary-hover",
                pulse,
              )}
            />
            <div
              className={clx(
                "h-12 rounded-md bg-mtogo-action-primary-hover xsmall:w-44",
                pulse,
              )}
            />
          </div>
          <div className="hidden h-6 xsmall:block" />
        </div>
      </div>
      <div className="content-container flex flex-col gap-4 py-4 xsmall:py-6 small:py-8">
        <div
          className={clx(
            "h-7 w-48 rounded-card bg-mtogo-border-subtle xsmall:h-8",
            pulse,
          )}
        />
        <ul className={restaurantGridColumns}>
          {Array.from({ length: 12 }, (_, index) => (
            <li
              key={index}
              className={clx("flex flex-col gap-3", shownAt(index))}
            >
              <div
                className={clx(
                  "aspect-[2/1] rounded-card bg-mtogo-surface-selected xsmall:aspect-video",
                  pulse,
                )}
              />
              <div className="flex flex-col gap-2 px-0.5">
                <div
                  className={clx(
                    "h-5 w-2/3 rounded-card bg-mtogo-border-subtle",
                    pulse,
                  )}
                />
                <div
                  className={clx(
                    "h-5 w-1/3 rounded-card bg-mtogo-border-subtle",
                    pulse,
                  )}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
