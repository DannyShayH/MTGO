import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import { ExecArgs } from "@medusajs/framework/types"
import {
  createApiKeysWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import register from "../../src/modules/postal-code/data/postal-codes.json"
import OpeningHoursFeatureFlag from "../../src/feature-flags/opening-hours"
import { syncPostalCodeRegisterWorkflow } from "../../src/workflows/postal-codes"
import { createAuthorizedStaffWorkflow } from "../../src/workflows/restaurant-staff"
import seedDemoMenu from "../../src/scripts/seed-demo-menu"

jest.setTimeout(180000)

const claimsOf = (token: string) =>
  JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())

/** Copenhagen wall-clock weekday and time of an instant, read independently of the code under test. */
const copenhagenClock = (instant: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Copenhagen",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant))

/** Customers see a Restaurant's opening hours and next opening on browse and menu, only with the flag on (#274). */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_store_opening_hours_http",
  env: { JWT_SECRET: "ci-only-store-opening-hours-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer }) => {
    let admin: { authorization: string }
    let store: { "x-publishable-api-key": string }
    let restaurantId: string
    let staffId: string

    const flag = (on: boolean) =>
      getContainer()
        .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
        .setFlag(OpeningHoursFeatureFlag.key, on)
    const bearer = (actor_id: string, actor_type: string) =>
      `Bearer ${generateJwtToken(
        { actor_id, actor_type, auth_identity_id: "auth_test" },
        {
          secret: getContainer().resolve(
            ContainerRegistrationKeys.CONFIG_MODULE,
          ).projectConfig.http.jwtSecret,
          expiresIn: "1h",
        },
      )}`
    const staff = () => ({ authorization: bearer(staffId, "restaurant_staff") })
    const browsed = async () => {
      const response = await api.get("/store/restaurants", { headers: store })
      expect(response.status).toBe(200)
      return response.data.restaurants[0]
    }
    const menuRestaurant = async () => {
      const response = await api.get(
        `/store/restaurants/${restaurantId}/menu`,
        { headers: store },
      )
      expect(response.status).toBe(200)
      return response.data.restaurant
    }
    /** Staff save the week in the partner app; the route exists only with the flag on. */
    const saveHours = async (
      periods: { weekday: number; opens_at: number; closes_at: number }[],
    ) => {
      const path = `/partner/restaurants/${restaurantId}/opening-hours`
      const { revision } = (await api.get(path, { headers: staff() })).data
      const response = await api.put(
        path,
        { revision, periods },
        { headers: staff() },
      )
      expect(response.status).toBe(200)
    }
    const setOpen = async (open: boolean) => {
      const response = await api.post(
        `/partner/restaurants/${restaurantId}/${open ? "open" : "close"}`,
        {},
        { headers: staff() },
      )
      expect(response.status).toBe(200)
    }

    /** Lunch every day and a Friday night past midnight. */
    const WEEK = [
      ...[1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        opens_at: 660,
        closes_at: 840,
      })),
      { weekday: 5, opens_at: 1020, closes_at: 120 },
    ]

    beforeEach(async () => {
      const container = getContainer()
      await syncPostalCodeRegisterWorkflow(container).run({
        input: { postal_codes: register.postal_codes },
      })
      const user = await container
        .resolve(Modules.USER)
        .createUsers({ email: "operator@example.test" })
      admin = { authorization: bearer(user.id, "user") }
      const {
        result: [channel],
      } = await createSalesChannelsWorkflow(container).run({
        input: { salesChannelsData: [{ name: "Default Sales Channel" }] },
      })
      const {
        result: [key],
      } = await createApiKeysWorkflow(container).run({
        input: {
          api_keys: [
            { title: "Customer app", type: "publishable", created_by: "" },
          ],
        },
      })
      await linkSalesChannelsToApiKeyWorkflow(container).run({
        input: { id: key.id, add: [channel.id] },
      })
      store = { "x-publishable-api-key": key.token }

      restaurantId = (
        await api.post(
          "/admin/restaurants",
          {
            name: "Pizzeria Nørrebro",
            address_street: "Nørrebrogade 1",
            address_postal_code: "2200",
            address_city: "København N",
            contact_phone: "+45 12 34 56 78",
            contact_email: "kontakt@pizzeria.example",
          },
          { headers: admin },
        )
      ).data.restaurant.id
      const path = `/admin/restaurants/${restaurantId}`
      await api.post(
        `${path}/commercial-terms`,
        { terms_version: "common_mvp_v1" },
        { headers: admin },
      )
      await api.post(
        `${path}/delivery-area-postal-codes/batch`,
        { add: ["2200"] },
        { headers: admin },
      )
      const registered = await api.post(
        "/auth/restaurant_staff/emailpass/register",
        { email: "mette@pizzeria.example", password: "ci-only-password" },
      )
      staffId = (
        await createAuthorizedStaffWorkflow(container).run({
          input: {
            restaurant_id: restaurantId,
            name: "Mette",
            email: "mette@pizzeria.example",
            auth_identity_id: claimsOf(registered.data.token).auth_identity_id,
          },
        })
      ).result.id
      await seedDemoMenu({ container, args: [restaurantId] } as ExecArgs)
      await api.post(`${path}/activate`, {}, { headers: admin })
    })
    afterEach(() => flag(false))

    it("returns the week and a closed Restaurant's next opening on browse and menu with the flag on", async () => {
      flag(true)
      await saveHours(WEEK)

      const expectedWeek = [
        ...[1, 2, 3, 4].map((weekday) => ({
          weekday,
          opens_at: 660,
          closes_at: 840,
        })),
        { weekday: 5, opens_at: 660, closes_at: 840 },
        { weekday: 5, opens_at: 1020, closes_at: 120 },
        ...[6, 7].map((weekday) => ({
          weekday,
          opens_at: 660,
          closes_at: 840,
        })),
      ]
      for (const restaurant of [await browsed(), await menuRestaurant()]) {
        expect(restaurant).toMatchObject({
          is_open: false,
          opening_hours: expectedWeek,
        })
        const next = restaurant.next_opening_at as string
        const ahead = new Date(next).getTime() - Date.now()
        expect(ahead).toBeGreaterThan(0)
        expect(ahead).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000)
        expect(["11:00", "17:00"]).toContain(copenhagenClock(next))
      }
    })

    it("omits the next opening while the Restaurant is open, but keeps the week", async () => {
      flag(true)
      await saveHours(WEEK)
      await setOpen(true)

      for (const restaurant of [await browsed(), await menuRestaurant()]) {
        expect(restaurant.opening_hours).toHaveLength(8)
        expect(restaurant).not.toHaveProperty("next_opening_at")
      }
    })

    it("returns no hours for a Restaurant without opening hours, or for any Restaurant with the flag off", async () => {
      flag(true)
      for (const restaurant of [await browsed(), await menuRestaurant()]) {
        expect(restaurant).not.toHaveProperty("opening_hours")
        expect(restaurant).not.toHaveProperty("next_opening_at")
      }

      await saveHours(WEEK)
      flag(false)
      for (const restaurant of [await browsed(), await menuRestaurant()]) {
        expect(restaurant).not.toHaveProperty("opening_hours")
        expect(restaurant).not.toHaveProperty("next_opening_at")
      }
    })
  },
})
