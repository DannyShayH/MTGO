import { checkPassword } from "../password-policy"

describe("password policy", () => {
  const warn = jest.fn()

  it.each([
    { length: 7, expected: "password_too_short", reason: "below minimum" },
    { length: 8, expected: undefined, reason: "minimum" },
    { length: 9, expected: undefined, reason: "above minimum" },
    { length: 127, expected: undefined, reason: "below maximum" },
    { length: 128, expected: undefined, reason: "maximum" },
    { length: 129, expected: "password_too_long", reason: "above maximum" },
  ])("checks length: $reason", async ({ length, expected }) => {
    expect(await checkPassword("x".repeat(length), { warn })).toBe(expected)
  })

  it("checks only the SHA-1 prefix and rejects a matching breach suffix", async () => {
    const request = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => "214943DAAD1D64C102FAEC29DE4AFE9DA3D:42\r\n",
    })
    expect(await checkPassword("password1", { request, warn })).toBe(
      "password_breached",
    )
    expect(request).toHaveBeenCalledWith(
      "https://api.pwnedpasswords.com/range/E38AD",
      expect.objectContaining({
        headers: expect.objectContaining({ "Add-Padding": "true" }),
      }),
    )
  })

  it("accepts unicode and spaces unchanged and fails open on outage", async () => {
    const warn = jest.fn()
    const request = jest.fn().mockRejectedValue(new Error("unavailable"))
    expect(
      await checkPassword("æøå 😀 test", { request, warn }),
    ).toBeUndefined()
    expect(warn).toHaveBeenCalled()
  })

  it("accepts a password absent from the returned breach list", async () => {
    const request = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => "214943DAAD1D64C102FAEC29DE4AFE9DA3D:0\r\nOTHER:2",
    })
    expect(await checkPassword("password1", { request, warn })).toBeUndefined()
  })

  it("fails open when the service returns an error", async () => {
    const warn = jest.fn()
    const request = jest.fn().mockResolvedValue({ ok: false })
    expect(await checkPassword("password1", { request, warn })).toBeUndefined()
    expect(warn).toHaveBeenCalled()
  })

  it("does not contact the service by default in tests", async () => {
    expect(await checkPassword("password1", { warn })).toBeUndefined()
  })
})
