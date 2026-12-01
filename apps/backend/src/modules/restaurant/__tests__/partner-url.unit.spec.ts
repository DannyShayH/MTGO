import RestaurantModuleService from "../service"

describe("Restaurant staff invitation links", () => {
  it("defaults to the local partner app when no public URL is configured", async () => {
    const service = new RestaurantModuleService({})
    await expect(service.getPartnerUrl()).resolves.toBe("http://localhost:8100")
  })
})
