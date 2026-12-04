import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { resolveExecutable } from "./resolve-executable.mjs"

const script = fileURLToPath(
  new URL("./delete-delivered-branch.sh", import.meta.url),
)

test("delivery cleanup deletes an existing branch and tolerates its absence", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "delivery-cleanup-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const run = (command, args, options = {}) =>
    execFileSync(command, args, { cwd: dir, stdio: "pipe", ...options })

  run("git", ["init", "--bare", "remote.git"])
  run("git", ["init", "work"])
  const cwd = join(dir, "work")
  run("git", ["-C", cwd, "config", "user.name", "Test"])
  run("git", ["-C", cwd, "config", "user.email", "test@example.com"])
  run("git", ["-C", cwd, "commit", "--allow-empty", "-m", "test"])
  run("git", ["-C", cwd, "remote", "add", "origin", join(dir, "remote.git")])
  run("git", ["-C", cwd, "push", "origin", "HEAD:refs/heads/323-test"])

  const cleanup = (ref, remoteCwd = cwd) =>
    spawnSync(resolveExecutable("bash"), [script], {
      cwd: remoteCwd,
      env: { ...process.env, GITHUB_REF_NAME: ref },
      encoding: "utf8",
    })

  assert.equal(cleanup("ready/323-test").status, 0)
  assert.equal(
    run("git", [
      "-C",
      cwd,
      "ls-remote",
      "--heads",
      "origin",
      "323-test",
    ]).toString(),
    "",
  )
  assert.equal(cleanup("ready/323-test").status, 0)
  assert.notEqual(cleanup("ready/main").status, 0)
  assert.notEqual(cleanup("main").status, 0)
  run("git", ["-C", cwd, "remote", "remove", "origin"])
  assert.notEqual(cleanup("ready/323-test").status, 0)
})
