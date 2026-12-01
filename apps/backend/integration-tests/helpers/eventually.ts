/**
 * Waits until `check` holds, for work that finishes after a response, such
 * as an event subscriber (#285). Fails after `timeoutMs`.
 */
export async function eventually(
  check: () => Promise<unknown> | unknown,
  timeoutMs = 10000,
) {
  const deadline = Date.now() + timeoutMs
  while (!(await check())) {
    if (Date.now() > deadline)
      throw new Error(`condition not met in ${timeoutMs} ms`)
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}
