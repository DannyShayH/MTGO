const assert = require("node:assert/strict")
const { test } = require("node:test")
const { createLogRecord } = require("../record.cjs")

// An expected 4xx answer is information; anything else needs attention.
for (const { reason, status, level } of [
  { reason: "EP: no status, the service was unreachable", level: "warn" },
  { reason: "BVA: 399 is below the 4xx range", status: 399, level: "warn" },
  { reason: "BVA: 400 starts the 4xx range", status: 400, level: "info" },
  { reason: "BVA: 499 ends the 4xx range", status: 499, level: "info" },
  { reason: "BVA: 500 is above the 4xx range", status: 500, level: "warn" },
  { reason: "EP: an impossible status", status: 4000, level: "warn" },
])
  test(`upstream.request.failed level (${reason})`, () => {
    const record = createLogRecord("partner", "upstream.request.failed", {
      status,
    })
    assert.equal(record.level, level)
  })

test("a status changes the level of no other event", () => {
  const record = createLogRecord("partner", "request.failed", { status: 404 })
  assert.equal(record.level, "error")
})

for (const { reason, env, expected } of [
  { reason: "EP: a known environment", env: "staging", expected: "staging" },
  { reason: "EP: an unknown one", env: "secret", expected: "development" },
])
  test(`the environment is one of the known names (${reason})`, () => {
    assert.equal(
      createLogRecord("partner", "access.denied", {}, env).env,
      expected,
    )
  })

test("a request's fields keep their order and malformed ones are left out", () => {
  const { time: _time, ...record } = createLogRecord(
    "partner",
    "access.denied",
    {
      method: "POST",
      route: "/partner/orders/:id",
      order_id: "order_1",
      restaurant_id: "not an id",
      actor_id: "staff_1",
      actor_type: "staff",
      status: 403,
    },
    "test",
  )
  assert.equal(
    JSON.stringify(record),
    '{"level":"warn","service":"partner","env":"test","event":"access.denied","msg":"Access denied","status":403,"actor_type":"staff","actor_id":"staff_1","order_id":"order_1","route":"/partner/orders/:id","method":"POST"}',
  )
})

test("a malformed route and an unknown method are left out", () => {
  const record = createLogRecord("partner", "access.denied", {
    route: "/orders?token=secret",
    method: "TRACE",
  })
  assert.equal("route" in record, false)
  assert.equal("method" in record, false)
})

test("an event outside the vocabulary is refused", () => {
  assert.throws(
    () => createLogRecord("partner", "toString"),
    /Unknown application log event/,
  )
})
