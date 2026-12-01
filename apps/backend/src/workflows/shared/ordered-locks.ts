import type { ILockingModule } from "@medusajs/framework/types"

type LockExecutor = Pick<ILockingModule, "execute">

/**
 * Runs `job` holding every key in `keys`, taken one at a time in the given
 * order (#195). Pass several keys to one `execute` and the Redis provider
 * takes them in parallel, so two callers can each hold one key and wait for
 * the other until both time out, and a timed-out wait keeps the key it already
 * took until its lease expires. Here each key has its own single-key
 * `execute`, nested in order, so a caller waits only while holding the keys
 * before it in the same order, and a timed-out wait leaves nothing held: the
 * outer `execute` releases its key when the inner one throws.
 *
 * `timeout` (seconds) bounds the whole wait, not each key: every inner wait
 * gets what remains of it, at least the provider's one-second minimum.
 */
export function executeInOrder<T>(
  locking: LockExecutor,
  keys: readonly string[],
  job: (signal?: AbortSignal) => Promise<T>,
  options: { timeout: number; expire?: number },
): Promise<T> {
  const deadline = Date.now() + options.timeout * 1000
  const holdFrom = (index: number, signals: AbortSignal[]): Promise<T> => {
    if (index === keys.length)
      return job(signals.length ? AbortSignal.any(signals) : undefined)
    return locking.execute(
      keys[index],
      (signal?: AbortSignal) =>
        holdFrom(index + 1, signal ? [...signals, signal] : signals),
      {
        timeout: Math.max((deadline - Date.now()) / 1000, 1),
        ...(options.expire === undefined ? {} : { expire: options.expire }),
      },
    )
  }
  return holdFrom(0, [])
}
