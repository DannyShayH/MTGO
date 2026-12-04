import { EventEmitter } from "node:events"
import {
  busiestRestaurant,
  earningsMismatches,
  measureQueries,
} from "../earnings-performance-measurement"

const available = (amount: string) => ({
  status: "available" as const,
  amount,
})
const statement = (id: string, commission = "4.56") => ({
  restaurant: { id, name: `Restaurant ${id}` },
  lifecycle: "provisional" as const,
  completeness: "complete" as const,
  totals: { commission: available(commission), service_fee: available("50") },
  mtogo_funded_food_credits: available("0"),
})
const row = (id: string, commission = "4.56") => {
  const { totals, mtogo_funded_food_credits, ...rest } = statement(
    id,
    commission,
  )
  return {
    ...rest,
    totals: { ...totals, earnings: available("1"), mtogo_funded_food_credits },
  }
}

describe("earnings performance measurement", () => {
  it("selects the Restaurant with most Orders and ignores unrelated Orders", () => {
    expect(
      busiestRestaurant(
        [{ id: "a" }, { id: "b" }],
        [
          { restaurant_id: "a" },
          { restaurant_id: "b" },
          { restaurant_id: "b" },
          { restaurant_id: "other" },
          { restaurant_id: "other" },
          { restaurant_id: "other" },
        ],
      ),
    ).toEqual({ id: "b", orders: 2 })
    expect(busiestRestaurant([], [])).toBeUndefined()
    expect(busiestRestaurant([{ id: "a" }], [])).toEqual({ id: "a", orders: 0 })
  })

  it("counts queries during the read and removes its listener", async () => {
    const connection = new EventEmitter()
    connection.emit("query")
    const result = await measureQueries(connection, "earnings", async () => {
      connection.emit("query")
      connection.emit("query")
    })
    expect(result).toEqual({
      read: "earnings",
      ms: expect.any(Number),
      queries: 2,
    })
    expect(connection.listenerCount("query")).toBe(0)
  })

  it("removes its listener and propagates a read failure", async () => {
    const connection = new EventEmitter()
    const failure = new Error("read failed")
    await expect(
      measureQueries(connection, "earnings", async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
    expect(connection.listenerCount("query")).toBe(0)
  })

  it("names no Restaurant when every Earnings row is its own statement's summary", () => {
    expect(
      earningsMismatches(
        [row("a"), row("b")],
        [statement("b"), statement("a")],
      ),
    ).toEqual([])
  })

  it("names each Restaurant whose row differs from its statement or is missing", () => {
    expect(
      earningsMismatches(
        [row("a", "9.12"), row("b"), row("c")],
        [statement("a"), statement("b"), statement("d")],
      ),
    ).toEqual(["a", "c", "d"])
  })
})
