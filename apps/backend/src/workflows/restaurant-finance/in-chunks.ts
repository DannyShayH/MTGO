/**
 * At most this many ids in one `IN` filter: a read across every Restaurant
 * can name tens of thousands of Orders, and PostgreSQL takes at most 65,535
 * parameters in one query.
 */
export const IDS_PER_QUERY = 5000

/** `read` for each slice of `ids`, one slice at a time, results in order. */
export async function inChunks<T>(
  ids: string[],
  read: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  const results: T[] = []
  for (let start = 0; start < ids.length; start += IDS_PER_QUERY)
    results.push(...(await read(ids.slice(start, start + IDS_PER_QUERY))))
  return results
}
