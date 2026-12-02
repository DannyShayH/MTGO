import { EventEmitter } from "node:events"
import {
  busiestRestaurant,
  measureQueries,
} from "../earnings-performance-measurement"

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
})
