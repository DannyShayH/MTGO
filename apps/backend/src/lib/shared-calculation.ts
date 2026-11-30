/**
 * Shares a read-only calculation among callers who ask for the same key at
 * about the same time, without ever handing a caller a result that started
 * before it asked (#243). With no calculation for the key, a caller starts
 * one. While one runs, every caller that arrives joins a single queued
 * calculation, which starts when the running one has settled. So at most
 * two run or wait per key, however many callers arrive, and each caller sees
 * every fact recorded before it asked, as its own calculation would have.
 *
 * Nothing is kept after a calculation settles: this is not a cache. Each
 * caller gets its own copy of the result, so no caller can change another's.
 * The sharing is per process.
 */
export function createCalculationSharing<T>() {
  const running = new Map<string, Promise<T>>()
  const queued = new Map<string, Promise<T>>()

  const start = (key: string, calculate: () => Promise<T>) => {
    const calculation = calculate()
    running.set(key, calculation)
    const clear = () => {
      if (running.get(key) === calculation) running.delete(key)
    }
    calculation.then(clear, clear)
    return calculation
  }

  return async function share(
    key: string,
    calculate: () => Promise<T>,
  ): Promise<T> {
    let shared = queued.get(key)
    if (!shared) {
      const current = running.get(key)
      if (current) {
        // Starts once the running calculation has settled, either way.
        const next: Promise<T> = current
          .then(
            () => undefined,
            () => undefined,
          )
          .then(() => {
            if (queued.get(key) === next) queued.delete(key)
            return start(key, calculate)
          })
        queued.set(key, next)
        shared = next
      } else shared = start(key, calculate)
    }
    return structuredClone(await shared)
  }
}
