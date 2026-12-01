export type RedisModuleConfig = {
  resolve: string
  options: Record<string, unknown>
}

/**
 * How the Redis locking provider retries a taken key (#195). Its own backoff
 * doubles up to a second, so twenty requests queued on one delivery's keys
 * spent most of their time asleep after the key was free. Capped at 100 ms, a
 * waiter notices a released key within a tenth of a second, at the cost of at
 * most ten `SET NX` calls a second per waiter.
 */
export const REDIS_LOCKING_RETRY = {
  defaultRetryInterval: 20,
  maximumRetryInterval: 100,
}

/**
 * Medusa infrastructure modules backed by Redis: the event bus, the workflow
 * engine and the locking provider. Without a URL no modules are registered,
 * and Medusa keeps its local event bus, in-memory workflow engine and
 * in-memory locking. CI and the browser verification harness rely on that.
 */
export function redisModules(
  redisUrl: string | undefined,
): RedisModuleConfig[] {
  if (!redisUrl) {
    return []
  }

  return [
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: { redisUrl },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl } },
    },
    {
      resolve: "@medusajs/medusa/locking",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/locking-redis",
            id: "locking-redis",
            is_default: true,
            options: { redisUrl, ...REDIS_LOCKING_RETRY },
          },
        ],
      },
    },
  ]
}
