import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { readPublishedMenu } from "../../src/workflows/menu"
import seedFoodCatalogue from "../../src/migration-scripts/food-catalogue"
import { FOOD_CATALOGUE_MODULE } from "../../src/modules/food-catalogue"
import type FoodCatalogueModuleService from "../../src/modules/food-catalogue/service"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"

jest.setTimeout(240000)

/**
 * The Customer's Order pages show each dish in the Customer's language (#288):
 * the store Order reads carry the Danish and English names saved at placement.
 */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_customer_order_dish_names_http",
  env: { JWT_SECRET: "ci-only-customer-dish-names-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const { operations, placePaidOrder, signInAsStaffOf } = harness
    let customer: ReturnType<typeof harness.seeded>["customer"]
    let pizzeriaId: string
    beforeEach(() => {
      ;({ customer, pizzeriaId } = harness.seeded())
    })

    const rename = async (
      headers: Record<string, string>,
      name: { da: string; en: string },
    ) => {
      const labels = await getContainer()
        .resolve<FoodCatalogueModuleService>(FOOD_CATALOGUE_MODULE)
        .listFoodLabels({}, { take: null })
      const [{ dishes }] = await readPublishedMenu(getContainer(), pizzeriaId)
      const dish = dishes[0]
      const response = await api.post(
        `/partner/restaurants/${pizzeriaId}/dishes/${dish.id}`,
        {
          request_id: `rename-${dish.revision}-${Date.now()}`,
          revision: dish.revision,
          name,
          description: null,
          price: String(dish.price.amount),
          allergens: { status: "unknown" },
          food_labels: labels.map(({ id }) => ({
            food_label_id: id,
            state: "unknown",
          })),
        },
        { headers, validateStatus: () => true },
      )
      expect(response.status).toBe(200)
    }

    const orderAsCustomer = (id: string) =>
      api.get(`/store/orders/${id}?fields=*items`, { headers: customer })
    const historyAsCustomer = () =>
      api.get("/store/orders?fields=*items", { headers: customer })

    it("returns each line's names as purchased, whatever the menu says later", async () => {
      await seedFoodCatalogue({ container: getContainer() })
      const staff = await signInAsStaffOf(pizzeriaId, "mette@pizzeria.example")
      await rename(staff.headers, {
        da: "Margherita med frisk basilikum",
        en: "Margherita with fresh basil",
      })
      const order = await placePaidOrder(pizzeriaId)
      await rename(staff.headers, { da: "Ny pizza", en: "New pizza" })

      const purchased = {
        da: "Margherita med frisk basilikum",
        en: "Margherita with fresh basil",
      }
      const { data: detail } = await orderAsCustomer(order.id)
      expect(detail.order.items).toEqual([
        expect.objectContaining({ dish_name: purchased }),
      ])
      const { data: history } = await historyAsCustomer()
      expect(history.orders).toEqual([
        expect.objectContaining({
          id: order.id,
          items: [expect.objectContaining({ dish_name: purchased })],
        }),
      ])
    })

    it("returns an Order when its lines are not requested", async () => {
      const order = await placePaidOrder(pizzeriaId)
      const response = await api.get(`/store/orders/${order.id}?fields=id`, {
        headers: customer,
      })
      expect(response.status).toBe(200)
      expect(response.data.order.id).toBe(order.id)
      expect(response.data.order.items).toBeUndefined()
    })

    it("has no names for a line placed before they were saved", async () => {
      const order = await placePaidOrder(pizzeriaId)
      const [record] = await operations().listOrderOperations({
        order_id: order.id,
      })
      await operations().updateOrderOperations({
        id: record.id,
        purchased_items: null,
      })

      const { data: detail } = await orderAsCustomer(order.id)
      expect(detail.order.items).toEqual([
        expect.objectContaining({
          dish_name: null,
          product_title: expect.any(String),
        }),
      ])
      const { data: history } = await historyAsCustomer()
      expect(history.orders[0].items).toEqual([
        expect.objectContaining({ dish_name: null }),
      ])
    })
  },
})
