import { createCalculationSharing } from "../shared-calculation"

/** A calculation the test finishes by hand, recording when each one started. */
function manualCalculations() {
  const started: { resolve: (value: { run: number }) => void }[] = []
  const calculate = () =>
    new Promise<{ run: number }>((resolve) => {
      started.push({ resolve })
    })
  const finish = (index: number) => started[index].resolve({ run: index })
  return { started, calculate, finish }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))

describe("createCalculationSharing", () => {
  it("never hands a caller a calculation that started before it asked, and queues one for all who arrive meanwhile", async () => {
    const share = createCalculationSharing<{ run: number }>()
    const { started, calculate, finish } = manualCalculations()

    const first = share("2026-11", calculate)
    const later = [1, 2, 3].map(() => share("2026-11", calculate))
    await settle()
    expect(started).toHaveLength(1)

    finish(0)
    await expect(first).resolves.toEqual({ run: 0 })
    await settle()
    expect(started).toHaveLength(2)

    finish(1)
    await expect(Promise.all(later)).resolves.toEqual([
      { run: 1 },
      { run: 1 },
      { run: 1 },
    ])
  })

  it("gives each caller its own copy", async () => {
    const share = createCalculationSharing<{ run: number }>()
    const { calculate, finish } = manualCalculations()

    const first = share("2026-11", calculate)
    const [second, third] = [
      share("2026-11", calculate),
      share("2026-11", calculate),
    ]
    finish(0)
    await first
    await settle()
    finish(1)
    const [a, b] = await Promise.all([second, third])
    a.run = 99

    expect(b).toEqual({ run: 1 })
  })

  it("rejects the callers of a failed calculation and starts afresh for the next caller", async () => {
    const share = createCalculationSharing<string>()
    const failing = share("2026-11", () =>
      Promise.reject(new Error("database gone")),
    )
    const queued = share("2026-11", () => Promise.resolve("recovered"))

    await expect(failing).rejects.toThrow("database gone")
    await expect(queued).resolves.toBe("recovered")
    await expect(
      share("2026-11", () => Promise.resolve("fresh")),
    ).resolves.toBe("fresh")
  })

  it("never shares between keys", async () => {
    const share = createCalculationSharing<{ run: number }>()
    const { started, calculate, finish } = manualCalculations()

    const october = share("2026-10", calculate)
    const november = share("2026-11", calculate)
    await settle()

    expect(started).toHaveLength(2)
    finish(0)
    finish(1)
    await expect(october).resolves.toEqual({ run: 0 })
    await expect(november).resolves.toEqual({ run: 1 })
  })
})
