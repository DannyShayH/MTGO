/**
 * Splits the coverage run's specs over the CI shards by duration instead of
 * Jest's path hash (`scripts/coverage-shards.mjs`). Durations come from
 * `spec-durations.json` (refreshed from a ready run's shard logs); a spec not
 * listed there is estimated from its number of tests. Within a shard Jest's
 * own order applies.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { relative, sep } from "node:path"
import {
  balanceShards,
  estimateSeconds,
} from "../../../scripts/coverage-shards.mjs"

const require = createRequire(import.meta.url)
const { default: Sequencer } = require("@jest/test-sequencer")

const durations = JSON.parse(
  readFileSync(new URL("./spec-durations.json", import.meta.url), "utf8"),
)

export default class DurationSequencer extends Sequencer {
  shard(tests, { shardIndex, shardCount }) {
    const byPath = new Map(
      tests.map((test) => [
        relative(test.context.config.rootDir, test.path).split(sep).join("/"),
        test,
      ]),
    )
    const specs = [...byPath].map(([path, test]) => ({
      path,
      seconds:
        durations[path] ??
        estimateSeconds(path, readFileSync(test.path, "utf8")),
    }))
    return balanceShards(specs, shardCount)[shardIndex - 1].map((path) =>
      byPath.get(path),
    )
  }
}
