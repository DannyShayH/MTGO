import type { RestaurantPhaseStatistics } from "../../../modules/order-operation/service"
import { createRestaurantPace } from "../restaurant-pace"

const spread = { samples: 5, median_seconds: 60, p80_seconds: 120 }
const statistics: RestaurantPhaseStatistics = {
  qualifying_orders: 5,
  to_preparation: spread,
  preparation: spread,
  to_pickup: spread,
}
const at = (time: string) => new Date(`2026-12-05T${time}.000Z`)

describe("A Restaurant's recent pace (#308)", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: at("17:02:00") })
  })
  afterEach(() => jest.useRealTimers())

  const pace = () => {
    const read = jest.fn(
      async (_restaurant_id: string, _before: Date) => statistics,
    )
    const keep = createRestaurantPace()
    const paceOf = (restaurant_id: string, milestone: Date) =>
      // A new reader each time, as the container gives.
      keep({ restaurantPhaseStatistics: read }, restaurant_id, milestone)
    return { read, paceOf }
  }

  it("is computed once for simultaneous and repeated reads, as of the five minutes the milestone falls in", async () => {
    const { read, paceOf } = pace()

    await Promise.all([
      paceOf("res_1", at("17:00:00")),
      paceOf("res_1", at("17:04:59")),
    ])
    expect(await paceOf("res_1", at("17:02:00"))).toEqual(statistics)

    expect(read.mock.calls).toEqual([["res_1", at("17:00:00")]])
  })

  it("is computed apart for another Restaurant and for a later milestone", async () => {
    const { read, paceOf } = pace()

    await paceOf("res_1", at("17:00:00"))
    await paceOf("res_2", at("17:00:00"))
    await paceOf("res_1", at("17:05:00"))

    expect(read.mock.calls).toEqual([
      ["res_1", at("17:00:00")],
      ["res_2", at("17:00:00")],
      ["res_1", at("17:05:00")],
    ])
  })

  it("is kept for five minutes, then computed as of the same time", async () => {
    const { read, paceOf } = pace()
    await paceOf("res_1", at("17:00:00"))

    jest.setSystemTime(at("17:06:59"))
    await paceOf("res_1", at("17:00:00"))
    expect(read).toHaveBeenCalledTimes(1)

    jest.setSystemTime(at("17:07:00"))
    await paceOf("res_1", at("17:00:00"))
    expect(read.mock.calls).toEqual([
      ["res_1", at("17:00:00")],
      ["res_1", at("17:00:00")],
    ])
  })

  it("does not keep a failed computation", async () => {
    const { read, paceOf } = pace()
    read.mockRejectedValueOnce(new Error("connection lost"))

    await expect(paceOf("res_1", at("17:00:00"))).rejects.toThrow(
      "connection lost",
    )
    expect(await paceOf("res_1", at("17:00:00"))).toEqual(statistics)
  })
})
