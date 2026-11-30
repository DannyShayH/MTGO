import assert from "node:assert/strict"
import { it } from "node:test"
import {
  createOwnProjection,
  createProjectionReloadGate,
  ownProjection,
} from "../own-projection.ts"

it("skips only recent hints after a successful projection in the same workspace", () => {
  let time = 1000
  const projection = createOwnProjection(() => time)
  assert.equal(projection.skip("delivery", "orders_hinted"), false)
  projection.begin("delivery")(true)
  const cases = [
    {
      reason: "BVA: one millisecond before expiry",
      workspace: "delivery",
      event: "orders_hinted",
      at: 3999,
      skip: true,
    },
    {
      reason: "BVA: at expiry",
      workspace: "delivery",
      event: "orders_hinted",
      at: 4000,
      skip: false,
    },
    {
      reason: "BVA: one millisecond after expiry",
      workspace: "delivery",
      event: "orders_hinted",
      at: 4001,
      skip: false,
    },
    {
      reason: "DT: another workspace",
      workspace: "orders",
      event: "orders_hinted",
      at: 1100,
      skip: false,
    },
    {
      reason: "DT: reconnect",
      workspace: "delivery",
      event: "stream_ready",
      at: 1100,
      skip: false,
    },
    {
      reason: "DT: failed check",
      workspace: "delivery",
      event: "reload_failed",
      at: 1100,
      skip: false,
    },
    {
      reason: "DT: reconcile",
      workspace: "delivery",
      event: "reconcile_due",
      at: 1100,
      skip: false,
    },
  ] as const
  for (const row of cases) {
    time = row.at
    assert.equal(
      projection.skip(row.workspace, row.event),
      row.skip,
      row.reason,
    )
  }
})

it("waits for a slow action before deciding whether to reread", async () => {
  const projection = createOwnProjection()
  const finish = projection.begin("delivery")
  let isSettled = false
  const waiting = projection.waitForActions("delivery").then(() => {
    isSettled = true
  })
  await new Promise((resolve) => setTimeout(resolve, 2100))
  const settledBeforeAction = isSettled
  finish(true)
  await waiting
  assert.equal(settledBeforeAction, false)
  assert.equal(projection.skip("delivery", "orders_hinted"), true)
})

it("does not suppress a hint while another action is pending or after it fails", () => {
  const projection = createOwnProjection()
  const first = projection.begin("orders")
  const second = projection.begin("orders")
  first(true)
  assert.equal(projection.skip("orders", "orders_hinted"), false)
  second(false)
  assert.equal(projection.skip("orders", "orders_hinted"), false)
})

it("waits for an in-flight action before deciding whether its hint is fresh", async () => {
  const projection = createOwnProjection()
  const finish = projection.begin("delivery")
  let isSettled = false
  const waiting = projection.waitForActions("delivery").then(() => {
    isSettled = true
  })
  await Promise.resolve()
  assert.equal(isSettled, false)
  finish(true)
  await waiting
  assert.equal(projection.skip("delivery", "orders_hinted"), true)
})

it("does not suppress hints when an action fails", async () => {
  const projection = createOwnProjection()
  const finish = projection.begin("orders")
  const waiting = projection.waitForActions("orders")
  finish(false)
  await waiting
  assert.equal(projection.skip("orders", "orders_hinted"), false)
})

it("lets a reconcile interrupt a hint waiting for an action", async () => {
  const finish = ownProjection.begin("orders")
  const gate = createProjectionReloadGate("orders")
  const decision = gate.shouldSkip(true)
  gate.force()
  assert.equal(await decision, false)
  finish(false)
})
