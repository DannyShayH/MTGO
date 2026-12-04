import { test } from "node:test"
import assert from "node:assert/strict"
import {
  balanceShards,
  estimateSeconds,
  mergeDurations,
  parseDurations,
} from "./coverage-shards.mjs"

test("estimates an HTTP spec from its tests and a unit spec as small", () => {
  const source = `
    it("one", async () => {})
    it("two", async () => {})
    it.each([1, 2])("three %s", async () => {})
  `
  // Boot plus 2.6 s per test, an it.each counted as three.
  assert.equal(
    estimateSeconds("integration-tests/http/menu.spec.ts", source),
    12 + 5 * 2.6,
  )
  assert.equal(estimateSeconds("src/lib/__tests__/x.unit.spec.ts", source), 2)
})

test("puts the longest specs first on the least loaded shard", () => {
  const shards = balanceShards(
    [
      { path: "a", seconds: 100 },
      { path: "b", seconds: 60 },
      { path: "c", seconds: 50 },
      { path: "d", seconds: 40 },
      { path: "e", seconds: 10 },
    ],
    3,
  )
  assert.deepEqual(shards, [["a"], ["b", "e"], ["c", "d"]])
})

test("assigns every spec exactly once, the same way whatever the input order", () => {
  const specs = Array.from({ length: 40 }, (_, index) => ({
    path: `spec-${index}`,
    seconds: (index * 7) % 23,
  }))
  const shards = balanceShards(specs, 3)
  const byPath = (a, b) => a.localeCompare(b)
  assert.deepEqual(
    shards.flat().sort(byPath),
    specs.map(({ path }) => path).sort(byPath),
  )
  assert.deepEqual(balanceShards([...specs].reverse(), 3), shards)
})

test("reads each spec's duration from a Jest log, colours and all", () => {
  const log = [
    "PASS integration-tests/http/menu.spec.ts (14.981 s)",
    "\u001b[0m\u001b[7m\u001b[1m\u001b[32m PASS \u001b[39m\u001b[22m\u001b[27m\u001b[0m \u001b[2mintegration-tests/http/\u001b[22m\u001b[1mpartner-me.spec.ts\u001b[22m (\u001b[0m\u001b[1m\u001b[41m14.408 s\u001b[49m\u001b[22m\u001b[0m)",
    "FAIL src/lib/__tests__/x.unit.spec.ts (2.5 s)",
    "PASS src/lib/__tests__/fast.unit.spec.ts",
  ].join("\n")
  assert.deepEqual(Object.fromEntries(parseDurations(log)), {
    "integration-tests/http/menu.spec.ts": 15,
    "integration-tests/http/partner-me.spec.ts": 14.4,
    "src/lib/__tests__/x.unit.spec.ts": 2.5,
  })
})

test("keeps known durations, updates measured ones and drops specs that no longer exist", () => {
  const merged = mergeDurations(
    { "a.spec.ts": 10, "gone.spec.ts": 5, "b.spec.ts": 20 },
    new Map([["a.spec.ts", 12]]),
    ["a.spec.ts", "b.spec.ts"],
  )
  assert.deepEqual(merged, { "a.spec.ts": 12, "b.spec.ts": 20 })
})
