import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import {
  DEMO_COVERS,
  demoCoverDirectory,
  demoCoverStaffEmail,
  demoStaffLoginFromEnv,
  describeDemoCovers,
} from "../covers"
import { ESTABLISHED_RESTAURANTS } from "../restaurants"
import { POPULATION_RESTAURANTS } from "../../statement-population-plan"

const dir = join(__dirname, "../covers")

describe("demo covers", () => {
  // The newcomer (#310) has none yet, as a Restaurant that just joined.
  it("gives every demo world Restaurant with history a cover", () => {
    const covered = new Set(DEMO_COVERS.map(({ restaurant }) => restaurant))
    const uncovered = ESTABLISHED_RESTAURANTS.map(({ name }) => name).filter(
      (name) => !covered.has(name),
    )
    expect(uncovered).toEqual([])
  })

  it("gives every statement population Restaurant a cover too (#328)", () => {
    // Staging holds the population (#235) beside the demo world, so its
    // Restaurants show on the homepage as well.
    const covered = new Set(DEMO_COVERS.map(({ restaurant }) => restaurant))
    expect(
      POPULATION_RESTAURANTS.map(({ name }) => name).filter(
        (name) => !covered.has(name),
      ),
    ).toEqual([])
  })

  it("lists each Restaurant and file once, with a credited Unsplash source", () => {
    const names = DEMO_COVERS.map(({ restaurant }) => restaurant)
    const files = DEMO_COVERS.map(({ file }) => file)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set(files).size).toBe(files.length)
    for (const cover of DEMO_COVERS) {
      expect(cover.photographer).not.toBe("")
      expect(cover.source).toMatch(/^https:\/\/unsplash\.com\/photos\/[\w-]+$/)
    }
    const credits = readFileSync(join(dir, "CREDITS.md"), "utf8")
    for (const { file } of DEMO_COVERS) expect(credits).toContain(`\`${file}\``)
  })

  it("ships exactly the listed files, each a WebP the photo workflow accepts", () => {
    const shipped = readdirSync(dir).filter((file) => file.endsWith(".webp"))
    expect(shipped.sort()).toEqual(DEMO_COVERS.map(({ file }) => file).sort())
    for (const { file } of DEMO_COVERS) {
      const bytes = readFileSync(join(dir, file))
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF")
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP")
      // The workflow refuses an input over 5 MB and an output over 1 MB.
      expect(bytes.length).toBeLessThan(512 * 1024)
    }
  })

  it("finds the photos from the source tree and from the staging build", () => {
    expect(demoCoverDirectory()).toBe(dir)
    // The compiled build has no images beside it; its working directory is
    // apps/backend/.medusa/server.
    const backend = join(__dirname, "../../../..")
    const build = join(backend, ".medusa/server")
    expect(demoCoverDirectory(build, join(build, "src/lib/demo-world"))).toBe(
      join(build, "../../src/lib/demo-world/covers"),
    )
  })

  it("describes only the outcomes that happened", () => {
    expect(
      describeDemoCovers({
        added: ["Ramen Koji"],
        replaced: [],
        kept: ["Restaurant Scarpetta", "Bistro Classen"],
        missing: [],
        staff_added: [],
        no_staff: [],
      }),
    ).toBe(
      [
        "Demo covers:",
        "  added (1): Ramen Koji",
        "  kept their cover (2): Restaurant Scarpetta, Bistro Classen",
      ].join("\n"),
    )
  })

  it("creates staff only with the demo world's login settings", () => {
    const login = { password: "long-enough", domain: "team.example" }
    expect(
      demoStaffLoginFromEnv({
        DEMO_WORLD_PASSWORD: login.password,
        DEMO_WORLD_EMAIL_DOMAIN: " Team.Example ",
      }),
    ).toEqual(login)
    expect(demoStaffLoginFromEnv({})).toBeUndefined()
    expect(
      demoStaffLoginFromEnv({
        DEMO_WORLD_PASSWORD: "short",
        DEMO_WORLD_EMAIL_DOMAIN: "team.example",
      }),
    ).toBeUndefined()
    const kaiyo = DEMO_COVERS.find(
      ({ restaurant }) => restaurant === "Kaiyo Sushi",
    )!
    expect(demoCoverStaffEmail(kaiyo, login.domain)).toBe(
      "staff.kaiyo-sushi@team.example",
    )
  })
})
