import { describe, it } from "node:test"
import { createElement } from "react"
import {
  assertOnlyTheStatusIsRead,
  loadSkeletonModule,
  markup,
} from "../../common/__tests__/skeleton-markup.ts"

const { OperationsSkeleton, RangeCardsSkeleton } = await loadSkeletonModule<
  typeof import("../components/operations-skeleton")
>("operations/components/operations-skeleton.tsx")

describe("The Operations skeleton (#287)", () => {
  it("is read as one loading status, not as grey blocks", () => {
    assertOnlyTheStatusIsRead(
      markup(createElement(OperationsSkeleton, { label: "Henter driften" })),
      "Henter driften",
    )
  })

  it("announces the range's cards on their own while another range loads", () => {
    assertOnlyTheStatusIsRead(
      markup(
        createElement(RangeCardsSkeleton, { label: "Loading operations" }),
      ),
      "Loading operations",
    )
  })
})
