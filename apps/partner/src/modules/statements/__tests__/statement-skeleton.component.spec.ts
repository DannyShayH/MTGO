import { describe, it } from "node:test"
import { createElement } from "react"
import {
  assertOnlyTheStatusIsRead,
  loadSkeletonModule,
  markup,
} from "../../common/__tests__/skeleton-markup.ts"

const { StatementSkeleton } = await loadSkeletonModule<
  typeof import("../components/statement-skeleton")
>("statements/components/statement-skeleton.tsx")

describe("The Statements skeleton (#287)", () => {
  it("is read as one loading status, not as grey blocks", () => {
    assertOnlyTheStatusIsRead(
      markup(createElement(StatementSkeleton, { label: "Henter opgørelse" })),
      "Henter opgørelse",
    )
  })

  it("is announced once with the page heading's shape too", () => {
    assertOnlyTheStatusIsRead(
      markup(
        createElement(StatementSkeleton, {
          label: "Loading statement",
          header: true,
        }),
      ),
      "Loading statement",
    )
  })
})
