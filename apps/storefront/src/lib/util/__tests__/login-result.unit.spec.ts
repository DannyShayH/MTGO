import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { loginStepOf, safeReturnPath, type LoginStep } from "../login-result.ts"

describe("what the backend's login answer asks for next", () => {
  const cases: { reason: string; result: unknown; expected: LoginStep }[] = [
    {
      reason: "EP: a token signs the Customer in",
      result: "token",
      expected: { step: "sign_in", token: "token" },
    },
    {
      reason: "EP: an unverified email is verified first",
      result: { verification_required: true, token: "limited" },
      expected: { step: "verify_email", token: "limited" },
    },
    {
      reason: "EP: a third-party provider's redirect is not supported",
      result: { location: "https://provider.test" },
      expected: { step: "unsupported" },
    },
    {
      reason: "DT: a redirect wins over a verification",
      result: {
        location: "https://provider.test",
        verification_required: true,
        token: "limited",
      },
      expected: { step: "unsupported" },
    },
    {
      reason: "EP: an object that needs no verification is not a token",
      result: { verification_required: false, token: "limited" },
      expected: { step: "unsupported" },
    },
  ]
  for (const { reason, result, expected } of cases)
    it(reason, () =>
      assert.deepEqual(
        loginStepOf(result as Parameters<typeof loginStepOf>[0]),
        expected,
      ),
    )
})

describe("where a Customer may be sent after signing in", () => {
  const cases = [
    {
      reason: "EP: a path on this site",
      next: "/dk/checkout",
      isAllowed: true,
    },
    { reason: "BVA: the root path", next: "/", isAllowed: true },
    { reason: "EP: another site", next: "https://evil.test", isAllowed: false },
    {
      reason: "EP: another site by host",
      next: "//evil.test",
      isAllowed: false,
    },
    {
      reason: "EP: a backslash, which browsers read as a slash",
      next: "/\\evil.test",
      isAllowed: false,
    },
    {
      reason: "EP: a tab, which browsers drop from between two slashes",
      next: "/\t/evil.test",
      isAllowed: false,
    },
    {
      reason: "EP: a line break, which browsers drop too",
      next: "/\r\n/evil.test",
      isAllowed: false,
    },
    {
      reason: "EP: a path that shortens to another host",
      next: "/dk/..//evil.test",
      isAllowed: false,
    },
    {
      reason: "EP: a full address inside the query stays on this site",
      next: "/dk/store?from=https://mtogo.test",
      isAllowed: true,
    },
    { reason: "BVA: empty", next: "", isAllowed: false },
    { reason: "EP: none", next: undefined, isAllowed: false },
  ]
  for (const { reason, next, isAllowed } of cases)
    it(reason, () =>
      assert.equal(safeReturnPath(next), isAllowed ? next : undefined),
    )
})
