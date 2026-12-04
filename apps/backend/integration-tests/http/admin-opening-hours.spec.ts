import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import OpeningHoursFeatureFlag from "../../src/feature-flags/opening-hours"
import { createRestaurantWorkflow } from "../../src/workflows/restaurants"
import { RESTAURANT_MODULE } from "../../src/modules/restaurant"
import type RestaurantModuleService from "../../src/modules/restaurant/service"
import { createAuthorizedStaffWorkflow } from "../../src/workflows/restaurant-staff"

jest.setTimeout(120000)

const claimsOf = (token: string) =>
  JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString())

/** Operators see a Restaurant's opening hours read-only and are warned before revoking its last staff member (#276). */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_admin_opening_hours_http",
  env: { JWT_SECRET: "ci-only-admin-opening-hours-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer }) => {
    let operator: { headers: { authorization: string } }
    let restaurantId: string
    let path: string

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
    /** Registers a login and makes it authorized staff, as accepting an invitation does. */
    const authorize = async (email: string) => {
      const registered = await api.post(
        "/auth/restaurant_staff/emailpass/register",
        { email, password: "ci-only-staff-password" },
      )
      const { result } = await createAuthorizedStaffWorkflow(
        getContainer(),
      ).run({
        input: {
          restaurant_id: restaurantId,
          name: email,
          email,
          auth_identity_id: claimsOf(registered.data.token).auth_identity_id,
        },
      })
      return result.id as string
    }
    /** Staff save the week in the partner app; operators cannot. */
    const saveHours = async (
      staffId: string,
      periods: { weekday: number; opens_at: number; closes_at: number }[],
    ) => {
      const response = await api.put(
        `/partner/restaurants/${restaurantId}/opening-hours`,
        { revision: 0, periods },
        { headers: { authorization: bearer(staffId, "restaurant_staff") } },
      )
      expect(response.status).toBe(200)
    }
    const detail = async () => {
      const response = await api.get(path, operator)
      expect(response.status).toBe(200)
      return response.data.restaurant
    }
    const warningsOf = (restaurant: {
      staff: { authorized: { revoke_warnings: string[] }[] }
    }) => restaurant.staff.authorized.map((member) => member.revoke_warnings)

    beforeEach(async () => {
      const user = await getContainer()
        .resolve(Modules.USER)
        .createUsers({ email: "operator@example.test" })
      operator = { headers: { authorization: bearer(user.id, "user") } }
      const { result } = await createRestaurantWorkflow(getContainer()).run({
        input: {
          name: "Pizzeria Nørrebro",
          address_street: "Nørrebrogade 1",
          address_postal_code: "2200",
          address_city: "København N",
          contact_phone: "+45 12 34 56 78",
          contact_email: "kontakt@pizzeria.example",
        },
      })
      restaurantId = result.restaurant.id
      path = `/admin/restaurants/${restaurantId}`
    })
    afterEach(() => flag(false))

    it("shows the week's opening hours on the Restaurant detail only with the flag on, past-midnight periods under the day they start", async () => {
      const staffId = await authorize("mette@pizzeria.example")
      flag(true)
      expect((await detail()).opening_hours).toEqual([])
      await saveHours(staffId, [
        { weekday: 5, opens_at: 1020, closes_at: 120 },
        { weekday: 2, opens_at: 1020, closes_at: 1320 },
        { weekday: 2, opens_at: 660, closes_at: 840 },
      ])

      expect((await detail()).opening_hours).toEqual([
        { weekday: 2, opens_at: 660, closes_at: 840 },
        { weekday: 2, opens_at: 1020, closes_at: 1320 },
        { weekday: 5, opens_at: 1020, closes_at: 120 },
      ])

      flag(false)
      expect(await detail()).not.toHaveProperty("opening_hours")
    })

    it("tells operators when the hours next open or close an active Restaurant, on the detail and the list, only with the flag on", async () => {
      const staffId = await authorize("mette@pizzeria.example")
      await getContainer()
        .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        .updateRestaurants({ id: restaurantId, is_active: true })
      flag(true)
      expect(await detail()).not.toHaveProperty("next_change")

      await saveHours(staffId, [
        { weekday: 1, opens_at: 660, closes_at: 1320 },
        { weekday: 5, opens_at: 1020, closes_at: 120 },
      ])
      const restaurant = await detail()
      // The save applies the hours at once, so the change is the one away from today's state.
      expect(restaurant.next_change).toEqual({
        kind: restaurant.is_open ? "closed" : "open",
        at: expect.any(String),
      })
      expect(Date.parse(restaurant.next_change.at)).toBeGreaterThan(Date.now())
      const listed = await api.get("/admin/restaurants", operator)
      expect(
        listed.data.restaurants.find(
          ({ id }: { id: string }) => id === restaurantId,
        ).next_change,
      ).toEqual(restaurant.next_change)

      flag(false)
      expect(await detail()).not.toHaveProperty("next_change")
      const unflagged = await api.get("/admin/restaurants", operator)
      expect(
        unflagged.data.restaurants.find(
          ({ id }: { id: string }) => id === restaurantId,
        ),
      ).not.toHaveProperty("next_change")
    })

    it("warns before revoking the last staff member that opening hours will still open the Restaurant", async () => {
      const staffId = await authorize("mette@pizzeria.example")
      flag(true)
      expect(warningsOf(await detail())).toEqual([["last_authorized_staff"]])

      await saveHours(staffId, [{ weekday: 1, opens_at: 660, closes_at: 1320 }])
      expect(warningsOf(await detail())).toEqual([["opening_hours_will_open"]])

      await authorize("jonas@pizzeria.example")
      expect(warningsOf(await detail())).toEqual([[], []])
    })

    it("keeps today's revoke warning with the flag off, even with opening hours saved", async () => {
      const staffId = await authorize("mette@pizzeria.example")
      flag(true)
      await saveHours(staffId, [{ weekday: 1, opens_at: 660, closes_at: 1320 }])
      flag(false)

      expect(warningsOf(await detail())).toEqual([["last_authorized_staff"]])
    })
  },
})
