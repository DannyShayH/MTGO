import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { createMedusaContainer } from "@medusajs/framework/utils"
import type { ILockingProvider } from "@medusajs/framework/types"
import redisLocking from "@medusajs/medusa/locking-redis"
import { REDIS_LOCKING_RETRY } from "../../../config/redis-modules"
import { executeInOrder } from "../ordered-locks"

/**
 * Runs against Medusa's real Redis locking provider (#195). In-memory locking,
 * which CI and the HTTP specs use, is covered by the delivery HTTP specs. The Redis cases need a
 * Redis server named by LOCKING_TEST_REDIS_URL: the devcontainer sets
 * redis://redis:6379 and the ready flow's coverage shards run a Redis
 * service. Without it (the pre-commit checks on a runner without Redis) they
 * are skipped. It is not REDIS_URL, which would switch the whole backend,
 * HTTP specs included, to Redis.
 */
const redisUrl = process.env.LOCKING_TEST_REDIS_URL
const describeRedis = redisUrl ? describe : describe.skip

type RedisProvider = ILockingProvider & {
  redisClient: { get(key: string): Promise<string | null>; quit(): unknown }
}

async function redisProvider(prefix: string): Promise<RedisProvider> {
  const container = createMedusaContainer()
  const [loader] = redisLocking.loaders!
  await loader({ container, options: { redisUrl, namespace: prefix } } as never)
  const [Provider] = redisLocking.services as unknown as [
    new (deps: unknown, options: unknown) => RedisProvider,
  ]
  return new Provider(
    {
      redisClient: container.resolve("redisClient"),
      prefix: container.resolve("prefix"),
    },
    REDIS_LOCKING_RETRY,
  )
}

const agentKey = "delivery-agent:agent_1"
const orderKey = "order-operation:order_1"

/** Twenty requests for the same delivery arriving together, each doing a little work under the locks. */
async function burst(run: () => Promise<unknown>) {
  const started = Date.now()
  const outcomes = await Promise.allSettled(
    Array.from({ length: 20 }, () => run()),
  )
  return { outcomes, elapsed: Date.now() - started }
}

describeRedis("executeInOrder with Redis locking", () => {
  let locking: RedisProvider
  let prefix: string

  beforeEach(async () => {
    prefix = `test-ordered-locks:${randomUUID()}:`
    locking = await redisProvider(prefix)
  })

  afterEach(async () => {
    await locking.redisClient.quit()
  })

  const held = async (key: string) =>
    (await locking.redisClient.get(`${prefix}${key}`)) !== null

  it("lets twenty competing requests on one delivery all finish within two seconds", async () => {
    let inside = 0
    let hasOverlapped = false
    const { outcomes, elapsed } = await burst(() =>
      executeInOrder(
        locking,
        [agentKey, orderKey],
        async () => {
          inside += 1
          if (inside > 1) hasOverlapped = true
          await sleep(10)
          inside -= 1
          return "recorded"
        },
        { timeout: 10 },
      ),
    )

    expect(outcomes.filter((o) => o.status === "rejected")).toEqual([])
    expect(hasOverlapped).toBe(false)
    expect(elapsed).toBeLessThan(2000)
    expect(await held(agentKey)).toBe(false)
    expect(await held(orderKey)).toBe(false)
  })

  it("leaves nothing held after a wait that timed out", async () => {
    await locking.acquire(orderKey, { ownerId: "sweep", expire: 30 })

    await expect(
      executeInOrder(locking, [agentKey, orderKey], async () => "recorded", {
        timeout: 1,
      }),
    ).rejects.toThrow("Timed-out acquiring lock.")

    expect(await held(agentKey)).toBe(false)
    // The next request for this agent is not blocked by a leftover lock.
    const started = Date.now()
    await expect(
      executeInOrder(locking, [agentKey], async () => "recorded", {
        timeout: 10,
      }),
    ).resolves.toBe("recorded")
    expect(Date.now() - started).toBeLessThan(500)
  })

  it("serializes a handover with the sweep that takes only the Order's guard, without a timeout", async () => {
    const runOrder: string[] = []
    const started = Date.now()
    const outcomes = await Promise.allSettled([
      executeInOrder(
        locking,
        [agentKey, orderKey],
        async () => {
          runOrder.push("handover")
          await sleep(20)
        },
        { timeout: 10 },
      ),
      locking.execute(
        orderKey,
        async () => {
          runOrder.push("sweep")
          await sleep(20)
        },
        { timeout: 10 },
      ),
    ])

    expect(outcomes.map((o) => o.status)).toEqual(["fulfilled", "fulfilled"])
    expect([...runOrder].sort()).toEqual(["handover", "sweep"])
    expect(Date.now() - started).toBeLessThan(1000)
    expect(await held(agentKey)).toBe(false)
    expect(await held(orderKey)).toBe(false)
  })

  // The reproduction of #195: what the delivery steps did before.
  describe("the provider's own multi-key execute", () => {
    it("keeps a key it took when the wait for another times out", async () => {
      await locking.acquire(orderKey, { ownerId: "sweep", expire: 30 })

      await expect(
        locking.execute([agentKey, orderKey], async () => "recorded", {
          timeout: 1,
        }),
      ).rejects.toThrow("Timed-out acquiring lock.")

      expect(await held(agentKey)).toBe(true)
    })

    // What acquireLockStep does with several keys and no owner.
    it("keeps a key acquire took when another is busy, and cannot take it again", async () => {
      await locking.acquire(orderKey, { ownerId: "sweep", expire: 30 })

      await expect(
        locking.acquire([agentKey, orderKey], { expire: 30 }),
      ).rejects.toThrow()
      await locking.release(orderKey, { ownerId: "sweep" })

      expect(await held(agentKey)).toBe(true)
      await expect(
        locking.acquire([agentKey, orderKey], { expire: 30 }),
      ).rejects.toThrow()
    })

    it("stalls competing requests that each took one of the keys", async () => {
      const { outcomes } = await burst(() =>
        locking.execute(
          [agentKey, orderKey],
          async () => {
            await sleep(10)
            return "recorded"
          },
          { timeout: 2 },
        ),
      )

      expect(
        outcomes.filter((o) => o.status === "rejected").length,
      ).toBeGreaterThan(0)
    })
  })
})
