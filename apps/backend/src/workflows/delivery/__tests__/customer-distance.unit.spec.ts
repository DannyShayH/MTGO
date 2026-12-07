import { calculateCustomerDistance } from "../customer-distance"

const destination = { destination_latitude: 0, destination_longitude: 1 }

describe("Customer distance", () => {
  it("reports approximately 111.2 km for one degree along the equator", () => {
    expect(
      calculateCustomerDistance({ latitude: 0, longitude: 0 }, destination),
    ).toBe(111200)
  })
  it("reports zero at the destination", () => {
    expect(
      calculateCustomerDistance({ latitude: 0, longitude: 1 }, destination),
    ).toBe(0)
  })
  it.each([
    { reason: "EP: withheld location", latitude: null, longitude: null },
    { reason: "EP: nonfinite latitude", latitude: NaN, longitude: 0 },
    { reason: "BVA: above north pole", latitude: 90.0001, longitude: 0 },
    { reason: "BVA: below south pole", latitude: -90.0001, longitude: 0 },
    { reason: "BVA: above longitude limit", latitude: 0, longitude: 180.0001 },
    { reason: "BVA: below longitude limit", latitude: 0, longitude: -180.0001 },
  ])("$reason", (location) => {
    expect(calculateCustomerDistance(location, destination)).toBeNull()
  })
  it.each([
    {
      reason: "EP: missing destination latitude",
      destination_latitude: null,
      destination_longitude: 0,
    },
    {
      reason: "EP: nonfinite destination longitude",
      destination_latitude: 0,
      destination_longitude: Infinity,
    },
    {
      reason: "BVA: destination beyond pole",
      destination_latitude: 90.0001,
      destination_longitude: 0,
    },
    {
      reason: "BVA: destination beyond longitude limit",
      destination_latitude: 0,
      destination_longitude: 180.0001,
    },
  ])("$reason", (target) => {
    expect(
      calculateCustomerDistance({ latitude: 0, longitude: 0 }, target),
    ).toBeNull()
  })
  it("accepts the pole and longitude boundaries", () => {
    expect(
      calculateCustomerDistance(
        { latitude: -90, longitude: -180 },
        { destination_latitude: 90, destination_longitude: 180 },
      ),
    ).toBe(20015100)
  })
  it("withholds distance without a geocoded destination", () => {
    expect(
      calculateCustomerDistance({ latitude: 0, longitude: 0 }, null),
    ).toBeNull()
  })
})
