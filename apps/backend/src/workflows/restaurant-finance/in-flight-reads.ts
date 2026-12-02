/** Share only reads with the same scope and key while they are still running. */
export function shareInFlightReads<T>() {
  const scopes = new WeakMap<object, Map<string, Promise<T>>>()
  return (scope: object, key: string, read: () => Promise<T>): Promise<T> => {
    let reads = scopes.get(scope)
    if (!reads) {
      reads = new Map()
      scopes.set(scope, reads)
    }
    const existing = reads.get(key)
    if (existing) return existing
    const pending = Promise.resolve().then(read)
    reads.set(key, pending)
    const clear = () => {
      if (reads.get(key) === pending) reads.delete(key)
    }
    pending.then(clear, clear)
    return pending
  }
}
