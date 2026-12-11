import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  isUploadablePhoto,
  photoPath,
  photoResultOf,
  type PhotoAction,
  type PhotoKind,
  type PhotoResult,
} from "../photo-request.ts"

const FIVE_MB = 5 * 1024 * 1024
const photoOf = (size: number) =>
  new File([new Uint8Array(size)], "photo.png", { type: "image/png" })

describe("which form entries are sent as a photo", () => {
  const cases: {
    reason: string
    entry: FormDataEntryValue | null
    expected: boolean
  }[] = [
    { reason: "EP: no entry", entry: null, expected: false },
    { reason: "EP: text instead of a file", entry: "photo", expected: false },
    { reason: "BVA: an empty file", entry: photoOf(0), expected: false },
    { reason: "BVA: one byte", entry: photoOf(1), expected: true },
    { reason: "BVA: exactly 5 MB", entry: photoOf(FIVE_MB), expected: true },
    {
      reason: "BVA: one byte over 5 MB",
      entry: photoOf(FIVE_MB + 1),
      expected: false,
    },
  ]
  for (const { reason, entry, expected } of cases)
    it(reason, () => assert.equal(isUploadablePhoto(entry), expected))
})

describe("the backend route of a photo", () => {
  it("EP: a cover belongs to the Restaurant", () =>
    assert.equal(
      photoPath("cover", "rest/1", "ignored"),
      "/partner/restaurants/rest%2F1/cover",
    ))
  it("EP: a dish photo belongs to the dish, with both ids escaped", () =>
    assert.equal(
      photoPath("dish", "rest/1", "dish?1"),
      "/partner/restaurants/rest%2F1/dishes/dish%3F1/photo",
    ))
})

describe("what the backend's photo answer means", () => {
  const url = "https://photos.test/1.webp"
  const cases: {
    reason: string
    kind: PhotoKind
    action: PhotoAction
    isOk: boolean
    body: unknown
    expected: PhotoResult
  }[] = [
    {
      reason: "DT: an attached cover gives its address and revision",
      kind: "cover",
      action: "attach",
      isOk: true,
      body: { cover: { url, revision: 2 } },
      expected: { url, revision: 2 },
    },
    {
      reason: "DT: an attached dish photo gives its address and revision",
      kind: "dish",
      action: "attach",
      isOk: true,
      body: { photo: { url, revision: 3 } },
      expected: { url, revision: 3 },
    },
    {
      reason: "DT: a removed photo has no address",
      kind: "dish",
      action: "remove",
      isOk: true,
      body: { photo: { url: null, revision: 4 } },
      expected: { url: null, revision: 4 },
    },
    {
      reason: "DT: an attached photo without an address is an error",
      kind: "dish",
      action: "attach",
      isOk: true,
      body: { photo: { url: null, revision: 4 } },
      expected: { error: "unknown_error" },
    },
    {
      reason: "DT: an answer for the other kind is an error",
      kind: "cover",
      action: "attach",
      isOk: true,
      body: { photo: { url, revision: 2 } },
      expected: { error: "unknown_error" },
    },
    {
      reason: "DT: an unreadable success is an error",
      kind: "cover",
      action: "attach",
      isOk: true,
      body: null,
      expected: { error: "unknown_error" },
    },
    {
      reason: "DT: a known refusal keeps its code",
      kind: "dish",
      action: "attach",
      isOk: false,
      body: { code: "photo_quota" },
      expected: { error: "photo_quota" },
    },
    {
      reason: "DT: an unknown refusal code is not passed on",
      kind: "dish",
      action: "attach",
      isOk: false,
      body: { code: "database_down" },
      expected: { error: "unknown_error" },
    },
    {
      reason: "DT: an unreadable refusal is an unknown error",
      kind: "dish",
      action: "remove",
      isOk: false,
      body: null,
      expected: { error: "unknown_error" },
    },
  ]
  for (const { reason, kind, action, isOk, body, expected } of cases)
    it(reason, () =>
      assert.deepEqual(photoResultOf({ kind, action, isOk, body }), expected),
    )
})
