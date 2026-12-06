import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { DELIVERY_MODULE } from ".."
import DeliveryModuleService from "../service"
import DeliveryAgent, {
  DeliveryAgentArea,
  DeliveryAgentInvitation,
} from "../models/delivery-agent"
import IntendedDelivery from "../models/intended-delivery"
import DeliveryAttention from "../models/delivery-attention"
import DeliveryContactAttempt from "../models/delivery-contact-attempt"
import DeliveryLocation from "../models/delivery-location"

jest.setTimeout(60 * 1000)

const CUTOFF = new Date("2026-11-30T23:00:00Z")
const minutes = (offset: number) =>
  new Date(CUTOFF.getTime() + offset * 60 * 1000)
const BEFORE = minutes(-1)
const AFTER = minutes(1)

let reference = 1000

const delivery = (
  order_id: string,
  restaurant_id: string,
  outcome: { terminal_outcome?: "delivered" | "failed"; terminal_at?: Date },
) => ({
  order_id,
  restaurant_id,
  restaurant_name: "Restaurant",
  pickup_address: "Vej 1",
  pickup_postal_code: "2100",
  destination_postal_code: "2200",
  order_reference: ++reference,
  accepted_at: new Date("2026-11-30T20:00:00Z"),
  release_at: new Date("2026-11-30T20:00:00Z"),
  claim_deadline: new Date("2026-11-30T20:10:00Z"),
  ...outcome,
})

/**
 * The delivered handovers a statement checks against finance (#292, #328):
 * every one before the cutoff, for the Restaurants asked, as plain rows in
 * Order id order.
 */
moduleIntegrationTestRunner<DeliveryModuleService>({
  moduleName: DELIVERY_MODULE,
  moduleModels: [
    DeliveryAgent,
    DeliveryAgentArea,
    DeliveryAgentInvitation,
    IntendedDelivery,
    DeliveryAttention,
    DeliveryContactAttempt,
    DeliveryLocation,
  ],
  resolve: "./src/modules/delivery",
  testSuite: ({ service }) => {
    const delivered = (terminal_at: Date) => ({
      terminal_outcome: "delivered" as const,
      terminal_at,
    })

    beforeEach(async () => {
      await service.createIntendedDeliveries([
        delivery("order_c", "rest_1", delivered(BEFORE)),
        delivery("order_a", "rest_2", delivered(BEFORE)),
        delivery("order_h", "rest_1", delivered(CUTOFF)),
        delivery("order_b", "rest_1", delivered(AFTER)),
        delivery("order_d", "rest_1", {
          terminal_outcome: "failed",
          terminal_at: BEFORE,
        }),
        delivery("order_e", "rest_1", {}),
        delivery("order_f", "rest_3", delivered(BEFORE)),
        delivery("order_g", "rest_1", delivered(BEFORE)),
      ])
      const [deleted] = await service.listIntendedDeliveries({
        order_id: "order_g",
      })
      await service.softDeleteIntendedDeliveries([deleted.id])
    })

    const listed = async () =>
      (
        await service.listDeliveredHandovers({
          restaurant_id: ["rest_1", "rest_2"],
          before: CUTOFF,
        })
      ).map(({ order_id }) => order_id)

    it.each([
      {
        order: "order_c",
        isListed: true,
        reason: "BVA: delivered one minute before the cutoff",
      },
      {
        order: "order_h",
        isListed: false,
        reason: "BVA: delivered at the cutoff, which is exclusive",
      },
      {
        order: "order_b",
        isListed: false,
        reason: "BVA: delivered one minute after the cutoff",
      },
      {
        order: "order_d",
        isListed: false,
        reason: "EP: a failed delivery is no handover",
      },
      {
        order: "order_e",
        isListed: false,
        reason: "EP: a delivery still under way is no handover",
      },
      {
        order: "order_f",
        isListed: false,
        reason: "EP: another Restaurant's handover",
      },
      {
        order: "order_g",
        isListed: false,
        reason: "EP: a deleted delivery",
      },
    ])("$order is listed: $isListed ($reason)", async ({ order, isListed }) => {
      expect((await listed()).includes(order)).toBe(isListed)
    })

    it("lists plain rows in Order id order", async () => {
      await expect(
        service.listDeliveredHandovers({
          restaurant_id: ["rest_1", "rest_2"],
          before: CUTOFF,
        }),
      ).resolves.toEqual([
        { restaurant_id: "rest_2", order_id: "order_a", terminal_at: BEFORE },
        { restaurant_id: "rest_1", order_id: "order_c", terminal_at: BEFORE },
      ])
    })

    it("lists nothing for no Restaurants", async () => {
      await expect(
        service.listDeliveredHandovers({ restaurant_id: [], before: CUTOFF }),
      ).resolves.toEqual([])
    })
  },
})
