import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { resolveExecutable } from "./resolve-executable.mjs"

const workspaces = [
  "apps/storefront",
  "apps/partner",
  "packages/i18n",
  "packages/logging",
  "packages/next-react",
  "packages/ui",
]

// A repository with the six workspaces and an npm that writes the report a
// test asks for, the way `npm run test:coverage` does in each workspace.
async function fakeRepository(report) {
  const root = await mkdtemp(join(tmpdir(), "frontend-coverage-test-"))
  spawnSync(resolveExecutable("git"), ["init", "--quiet"], { cwd: root })
  for (const workspace of workspaces) {
    await mkdir(join(root, workspace), { recursive: true })
  }
  await mkdir(join(root, "bin"))
  await writeFile(
    join(root, "bin/npm"),
    `#!/bin/sh\nmkdir -p coverage\ncase "$PWD" in\n${report}\nesac\n`,
    { mode: 0o755 },
  )
  const run = () =>
    spawnSync(
      resolveExecutable("bash"),
      [fileURLToPath(new URL("./frontend-coverage.sh", import.meta.url))],
      {
        cwd: root,
        env: {
          ...process.env,
          PATH: `${join(root, "bin")}:${process.env.PATH}`,
        },
      },
    )
  return { root, run }
}

const lcov = (file) => `TN:\\nSF:${file}\\nDA:1,1\\nLF:1\\nLH:1\\nend_of_record`

test("makes every workspace's report relative to the repository root", async () => {
  const { root, run } = await fakeRepository(
    `*) printf '${lcov("src/lib/a.ts")}\\n' > coverage/lcov.info ;;`,
  )
  try {
    const result = run()
    assert.equal(result.status, 0, result.stderr.toString())
    for (const workspace of workspaces) {
      const report = await readFile(
        join(root, workspace, "coverage/lcov.info"),
        "utf8",
      )
      assert.match(report, new RegExp(`^SF:${workspace}/src/lib/a\\.ts$`, "m"))
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("fails when a workspace writes no report", async () => {
  const { root, run } = await fakeRepository(
    `*/packages/logging) ;;\n*) printf '${lcov("src/a.ts")}\\n' > coverage/lcov.info ;;`,
  )
  try {
    const result = run()
    assert.equal(result.status, 1)
    assert.match(
      result.stderr.toString(),
      /packages\/logging wrote no coverage report/,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("fails when a report names a file outside its workspace", async () => {
  for (const outside of ["../../packages/i18n/src/a.ts", "/elsewhere/a.ts"]) {
    const { root, run } = await fakeRepository(
      `*/apps/partner) printf '${lcov(outside)}\\n' > coverage/lcov.info ;;\n*) printf '${lcov("src/a.ts")}\\n' > coverage/lcov.info ;;`,
    )
    try {
      const result = run()
      assert.equal(result.status, 1, outside)
      assert.match(
        result.stderr.toString(),
        /apps\/partner reported a file outside the workspace/,
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  }
})
