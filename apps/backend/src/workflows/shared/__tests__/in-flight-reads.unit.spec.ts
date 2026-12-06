import { shareInFlightReads } from "../in-flight-reads"

describe("in-flight reads", () => {
  it("shares matching concurrent reads and starts a fresh read after completion", async () => {
    const share = shareInFlightReads<number>()
    const scope = {}
    let finish: (value: number) => void = () => {}
    const read = jest.fn(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve
        }),
    )
    const first = share(scope, "month", read)
    const second = share(scope, "month", read)
    await Promise.resolve()
    expect(read).toHaveBeenCalledTimes(1)
    finish(42)
    await expect(Promise.all([first, second])).resolves.toEqual([42, 42])
    await expect(share(scope, "month", async () => 43)).resolves.toBe(43)
  })

  it("isolates scopes and keys and retries after a failure", async () => {
    const share = shareInFlightReads<number>()
    const scope = {}
    const failure = new Error("failed")
    const first = share(scope, "month", async () => {
      throw failure
    })
    const otherScope = share({}, "month", async () => 1)
    const otherKey = share(scope, "other", async () => 2)
    await expect(first).rejects.toBe(failure)
    await expect(Promise.all([otherScope, otherKey])).resolves.toEqual([1, 2])
    await expect(share(scope, "month", async () => 3)).resolves.toBe(3)
  })
})
