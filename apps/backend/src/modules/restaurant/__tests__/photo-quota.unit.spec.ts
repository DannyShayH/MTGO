import { checkPhotoQuota } from "../photo-quota"

const now = new Date("2026-11-30T12:00:00.000Z")
const yesterday = new Date("2026-11-29T12:00:00.000Z")
const MB = 1024 * 1024

/** `count` attached photos of `size_bytes` each, with their recorded changes. */
function attached(count: number, size_bytes = 30_000, occurred_at = now) {
  const attachments = Array.from({ length: count }, (_, index) => ({
    id: `phat_${index}`,
    size_bytes,
    request_id: `request-${index}`,
    occurred_at,
  }))
  const changes = attachments.map(({ request_id }) => ({
    request_id,
    action: "attach",
    occurred_at,
  }))
  return { attachments, changes }
}

const codeOf = (check: () => void) => {
  try {
    check()
    return null
  } catch (error) {
    return (error as { code?: string }).code
  }
}

describe("checkPhotoQuota", () => {
  it.each([
    {
      reason: "BVA: the 20th new photo of the day is allowed",
      history: attached(19),
      is_seed: false,
      expected: null,
    },
    {
      reason: "BVA: an ordinary 21st new photo of the day is refused",
      history: attached(20),
      is_seed: false,
      expected: "photo_rate_limit",
    },
    {
      reason: "decision table: a seed skips the daily count (#278)",
      history: attached(20),
      is_seed: true,
      expected: null,
    },
    {
      reason: "EP: yesterday's photos do not count for today",
      history: attached(20, 30_000, yesterday),
      is_seed: false,
      expected: null,
    },
    {
      reason: "BVA: a seed may add the 100th photo",
      history: attached(99),
      is_seed: true,
      expected: null,
    },
    {
      reason: "BVA, decision table: a seed is still refused the 101st photo",
      history: attached(100),
      is_seed: true,
      expected: "photo_quota",
    },
    {
      reason: "decision table: replacing a photo leaves the count unchanged",
      history: attached(100),
      is_seed: true,
      current_id: "phat_0",
      expected: null,
    },
    {
      reason: "BVA: a photo that makes exactly 50 MB is allowed",
      history: attached(24, 2 * MB, yesterday),
      is_seed: false,
      added_bytes: 2 * MB,
      expected: null,
    },
    {
      reason:
        "BVA, decision table: one byte over 50 MB is refused, also for a seed",
      history: attached(24, 2 * MB, yesterday),
      is_seed: true,
      added_bytes: 2 * MB + 1,
      expected: "photo_quota",
    },
    {
      reason: "BVA: a Restaurant already at 50 MB is refused before processing",
      history: attached(25, 2 * MB, yesterday),
      is_seed: false,
      expected: "photo_quota",
    },
  ])("$reason", ({ history, is_seed, current_id, added_bytes, expected }) => {
    expect(
      codeOf(() =>
        checkPhotoQuota({
          ...history,
          now,
          is_seed,
          current_id,
          added_bytes,
        }),
      ),
    ).toBe(expected)
  })
})
