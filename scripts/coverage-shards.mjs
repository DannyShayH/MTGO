#!/usr/bin/env node
/**
 * Balances the backend coverage shards by how long each spec takes (#315
 * follow-up of #320). Jest's own `--shard` splits spec files by a hash of
 * their path into equal counts, so one shard could get most of the slow
 * HTTP specs: 3.5, 5.3 and 8.2 minutes of tests in one ready run.
 *
 * `apps/backend/integration-tests/duration-sequencer.mjs` uses
 * `balanceShards` with the durations in
 * `apps/backend/integration-tests/spec-durations.json`, and estimates a spec
 * that is not listed. Refresh that file from the last ready run's shard logs:
 *
 *   node scripts/coverage-shards.mjs refresh [run id]
 */
import { execFileSync } from "node:child_process"
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { resolveExecutable } from "./resolve-executable.mjs"

/** Booting a Medusa app and migrating its database, per HTTP spec. */
const HTTP_SPEC_BOOT_SECONDS = 12
const HTTP_TEST_SECONDS = 2.6
/** An `it.each` usually covers a few cases. */
const EACH_TESTS = 3
const UNIT_SPEC_SECONDS = 2

/** A spec's expected duration when no measurement exists yet. */
export function estimateSeconds(path, source) {
  if (!path.includes("integration-tests/http/")) return UNIT_SPEC_SECONDS
  const tests = (source.match(/^\s*it\(/gm) ?? []).length
  const each = (source.match(/^\s*it\.each\b/gm) ?? []).length
  return (
    HTTP_SPEC_BOOT_SECONDS + (tests + each * EACH_TESTS) * HTTP_TEST_SECONDS
  )
}

/**
 * Specs over `count` shards: longest first, each onto the least loaded
 * shard (the lowest on a tie). Ties between specs go by path, so the same
 * specs always give the same shards, whatever order they arrive in.
 */
export function balanceShards(specs, count) {
  const shards = Array.from({ length: count }, () => ({
    seconds: 0,
    paths: [],
  }))
  const ordered = [...specs].sort(
    (a, b) => b.seconds - a.seconds || a.path.localeCompare(b.path),
  )
  for (const spec of ordered) {
    const lightest = shards.reduce(
      (least, shard) => (shard.seconds < least.seconds ? shard : least),
      shards[0],
    )
    lightest.seconds += spec.seconds
    lightest.paths.push(spec.path)
  }
  return shards.map(({ paths }) => paths)
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g

/** Each spec's duration in seconds (one decimal) from a Jest log. */
export function parseDurations(log) {
  const durations = new Map()
  for (const line of log.replace(ANSI, "").split("\n")) {
    const match =
      /(?:PASS|FAIL)\s+(\S+\.spec\.[jt]s)\s+\((\d+(?:\.\d+)?) s\)/.exec(line)
    if (match) durations.set(match[1], Math.round(Number(match[2]) * 10) / 10)
  }
  return durations
}

/** Known durations, updated with the measured ones, for the specs that exist. */
export function mergeDurations(known, measured, existing) {
  return Object.fromEntries(
    [...existing]
      .sort((a, b) => a.localeCompare(b))
      .flatMap((path) => {
        const seconds = measured.get(path) ?? known[path]
        return seconds === undefined ? [] : [[path, seconds]]
      }),
  )
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const backend = join(root, "apps/backend")
const DURATIONS_FILE = join(backend, "integration-tests/spec-durations.json")

/** Every spec the coverage run includes, relative to apps/backend. */
function coverageSpecs() {
  const found = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (name === "node_modules") continue
      if (statSync(path).isDirectory()) walk(path)
      else found.push(relative(backend, path))
    }
  }
  walk(join(backend, "src"))
  walk(join(backend, "integration-tests/http"))
  return found.filter(
    (path) =>
      /^src\/.*__tests__\/.*\.unit\.spec\.[jt]s$/.test(path) ||
      /^integration-tests\/http\/[^/]+\.spec\.[jt]s$/.test(path),
  )
}

function refresh(runId) {
  const gh = (args, options = {}) =>
    execFileSync(resolveExecutable("gh"), args, {
      encoding: "utf8",
      ...options,
    })
  const id =
    runId ??
    JSON.parse(
      gh([
        "run",
        "list",
        "--workflow",
        "on_ready.yml",
        "--status",
        "success",
        "--limit",
        "1",
        "--json",
        "databaseId",
      ]),
    )[0]?.databaseId
  if (!id) throw new Error("No successful ready run found")
  const dir = mkdtempSync(join(tmpdir(), "coverage-shards-"))
  try {
    gh(
      [
        "run",
        "download",
        String(id),
        "--pattern",
        "backend-coverage-log-*",
        "--dir",
        dir,
      ],
      { stdio: "ignore" },
    )
    const logs = []
    const walk = (path) => {
      for (const name of readdirSync(path)) {
        const child = join(path, name)
        if (statSync(child).isDirectory()) walk(child)
        else if (name.endsWith(".log")) logs.push(readFileSync(child, "utf8"))
      }
    }
    walk(dir)
    const measured = parseDurations(logs.join("\n"))
    let known = {}
    try {
      known = JSON.parse(readFileSync(DURATIONS_FILE, "utf8"))
    } catch {
      // The first refresh.
    }
    const merged = mergeDurations(known, measured, coverageSpecs())
    writeFileSync(DURATIONS_FILE, `${JSON.stringify(merged, null, 2)}\n`)
    process.stdout.write(
      `Ready run ${id}: ${measured.size} measured specs, ${Object.keys(merged).length} listed in ${relative(root, DURATIONS_FILE)}\n`,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, runId] = process.argv.slice(2)
  if (command === "refresh") refresh(runId)
  else {
    process.stderr.write(
      "Usage: node scripts/coverage-shards.mjs refresh [run id]\n",
    )
    process.exit(2)
  }
}
