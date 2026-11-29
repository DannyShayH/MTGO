import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { ConnectionEvent } from "../../orders/connection.ts"
import {
  FRESH_AFTER_MOUNT_MS,
  isFirstShowing,
  shouldSkipReload,
} from "../feed-freshness.ts"

const MOUNTED_AT = 1_000_000

describe("The delivery feed's reread right after the page rendered (#270)", () => {
  it("counts two seconds after mount as fresh", () => {
    assert.equal(FRESH_AFTER_MOUNT_MS, 2000)
  })

  const rows: {
    reason: string
    event: ConnectionEvent
    afterMountMs: number
    hasReread: boolean
    isNewRender?: boolean
    skip: boolean
  }[] = [
    {
      reason:
        "DT: a view restored from the router cache (Back) rereads: it may be stale",
      event: "stream_ready",
      afterMountMs: 400,
      hasReread: false,
      isNewRender: false,
      skip: false,
    },
    {
      reason: "DT: the first ready just after mount: the server just rendered",
      event: "stream_ready",
      afterMountMs: 400,
      hasReread: false,
      skip: true,
    },
    {
      reason: "BVA: the first ready one millisecond inside the window",
      event: "stream_ready",
      afterMountMs: 1999,
      hasReread: false,
      skip: true,
    },
    {
      reason: "BVA: the first ready on the window's end rereads",
      event: "stream_ready",
      afterMountMs: 2000,
      hasReread: false,
      skip: false,
    },
    {
      reason: "BVA: the first ready one millisecond after the window rereads",
      event: "stream_ready",
      afterMountMs: 2001,
      hasReread: false,
      skip: false,
    },
    {
      reason: "DT: a reconnect's ready after an earlier reread rereads",
      event: "stream_ready",
      afterMountMs: 300,
      hasReread: true,
      skip: false,
    },
    {
      reason: "DT: a hint inside the window rereads: it may report a change",
      event: "orders_hinted",
      afterMountMs: 100,
      hasReread: false,
      skip: false,
    },
    {
      reason: "DT: focus inside the window rereads",
      event: "focused",
      afterMountMs: 100,
      hasReread: false,
      skip: false,
    },
    {
      reason: "DT: a due reconcile rereads",
      event: "reconcile_due",
      afterMountMs: 100,
      hasReread: false,
      skip: false,
    },
    {
      reason: "DT: an explicit refresh rereads",
      event: "refresh_requested",
      afterMountMs: 100,
      hasReread: false,
      skip: false,
    },
  ]
  for (const {
    reason,
    event,
    afterMountMs,
    hasReread,
    isNewRender = true,
    skip,
  } of rows)
    it(reason, () =>
      assert.equal(
        shouldSkipReload({
          event,
          isNewRender,
          mountedAt: MOUNTED_AT,
          now: MOUNTED_AT + afterMountMs,
          hasReread,
        }),
        skip,
      ),
    )
})

describe("Telling a new server render from a restored view (#270)", () => {
  it("shows a render first once, and a restored one as already shown", () => {
    const id = "render-abc"
    assert.equal(isFirstShowing(id), true)
    assert.equal(isFirstShowing(id), false)
    assert.equal(isFirstShowing("render-def"), true)
  })
})
