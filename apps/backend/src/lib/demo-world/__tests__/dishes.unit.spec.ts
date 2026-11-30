import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import {
  DEMO_DISH_PHOTOS,
  demoDishPhotoDirectory,
  describeDemoDishPhotos,
} from "../dishes"
import { DEMO_WORLD_RESTAURANTS } from "../restaurants"

const dir = join(__dirname, "../dishes")
const PRIMES = ["scarpetta", "mezze-vesterbro", "bistro-classen"]

describe("demo dish photos", () => {
  it("gives every dish and drink of the three prime Restaurants a photo", () => {
    for (const key of PRIMES) {
      const plan = DEMO_WORLD_RESTAURANTS.find((r) => r.key === key)!
      const planned = plan.menu.flatMap(({ dishes }) =>
        dishes.map((d) => d.key),
      )
      const photographed = DEMO_DISH_PHOTOS.filter(
        ({ restaurant }) => restaurant === key,
      ).map(({ dish }) => dish)
      expect(photographed.sort()).toEqual([...planned].sort())
    }
    expect(DEMO_DISH_PHOTOS).toHaveLength(76)
  })

  it("credits each photo with its photographer and a free licence", () => {
    const credits = readFileSync(join(dir, "CREDITS.md"), "utf8")
    for (const photo of DEMO_DISH_PHOTOS) {
      expect(photo.photographer).not.toBe("")
      expect(photo.source).toMatch(
        photo.licence === "Unsplash License"
          ? /^https:\/\/unsplash\.com\/photos\/[\w-]+$/
          : /^https:\/\/www\.pexels\.com\/photo\/[\w-]+\/$/,
      )
      expect(credits).toContain(`\`${photo.restaurant}/${photo.dish}.webp\``)
    }
  })

  it("ships exactly the listed files, each a WebP the photo workflow accepts", () => {
    const shipped = PRIMES.flatMap((key) =>
      readdirSync(join(dir, key))
        .filter((file) => file.endsWith(".webp"))
        .map((file) => `${key}/${file}`),
    )
    expect(shipped.sort()).toEqual(
      DEMO_DISH_PHOTOS.map(
        ({ restaurant, dish }) => `${restaurant}/${dish}.webp`,
      ).sort(),
    )
    for (const file of shipped) {
      const bytes = readFileSync(join(dir, file))
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF")
      expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP")
      expect(bytes.length).toBeLessThan(512 * 1024)
    }
  })

  it("finds the photos from the source tree and from the staging build", () => {
    expect(demoDishPhotoDirectory()).toBe(dir)
    const build = join(__dirname, "../../../..", ".medusa/server")
    expect(
      demoDishPhotoDirectory(build, join(build, "src/lib/demo-world")),
    ).toBe(join(build, "../../src/lib/demo-world/dishes"))
  })

  it("describes only the outcomes that happened", () => {
    expect(
      describeDemoDishPhotos({
        added: ["scarpetta/margherita"],
        replaced: [],
        kept: ["scarpetta/diavola", "scarpetta/ragu"],
        not_found: [],
        missing: ["Bistro Classen"],
        no_staff: [],
      }),
    ).toBe(
      [
        "Demo dish photos:",
        "  added (1): scarpetta/margherita",
        "  kept their photo (2): scarpetta/diavola, scarpetta/ragu",
        "  Restaurants not on this database (1): Bistro Classen",
      ].join("\n"),
    )
  })
})
