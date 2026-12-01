import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import OpeningHoursFeatureFlag from "../../src/feature-flags/opening-hours"
import { createRestaurantWorkflow } from "../../src/workflows/restaurants"
import {
  createAuthorizedStaffWorkflow,
  revokeRestaurantStaffWorkflow,
} from "../../src/workflows/restaurant-staff"
import { RESTAURANT_MODULE } from "../../src/modules/restaurant"
import type RestaurantModuleService from "../../src/modules/restaurant/service"

jest.setTimeout(120000)
medusaIntegrationTestRunner({
  dbName: "medusa_ci_partner_opening_hours_http",
  env: { JWT_SECRET: "ci-only-opening-hours-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer }) => {
    const flag = (on: boolean) =>
      getContainer()
        .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
        .setFlag(OpeningHoursFeatureFlag.key, on)
    const restaurant = (name: string) =>
      createRestaurantWorkflow(getContainer()).run({
        input: {
          name,
          address_street: "Street 1",
          address_postal_code: "2200",
          address_city: "Copenhagen",
          contact_phone: "+4512345678",
          contact_email: "test@example.com",
        },
      })
    const bearer = (id: string, type: string) =>
      generateJwtToken(
        { actor_id: id, actor_type: type, auth_identity_id: "auth_test" },
        {
          secret: getContainer().resolve(
            ContainerRegistrationKeys.CONFIG_MODULE,
          ).projectConfig.http.jwtSecret,
          expiresIn: "1h",
        },
      )
    const req = (token?: string) => ({
      headers: token ? { authorization: `Bearer ${token}` } : {},
      validateStatus: () => true,
    })
    it("saves atomically, refuses invalid or stale weeks and enforces access", async () => {
      const id = (await restaurant("First")).result.restaurant.id
      const other = (await restaurant("Second")).result.restaurant.id
      const registration = await api.post(
        "/auth/restaurant_staff/emailpass/register",
        { email: "staff@example.com", password: "ci-only-password" },
      )
      const { auth_identity_id } = JSON.parse(
        Buffer.from(
          registration.data.token.split(".")[1],
          "base64url",
        ).toString(),
      )
      const staff = (
        await createAuthorizedStaffWorkflow(getContainer()).run({
          input: {
            restaurant_id: id,
            name: "Test Staff",
            email: "staff@example.com",
            auth_identity_id,
          },
        })
      ).result.id
      const token = bearer(staff, "restaurant_staff")
      const url = `/partner/restaurants/${id}/opening-hours`
      flag(false)
      expect((await api.get(url, req(token))).status).toBe(404)
      expect(
        (await api.put(url, { revision: 0, periods: [] }, req(token))).status,
      ).toBe(404)
      flag(true)
      for (const unauthorized of [
        undefined,
        bearer("customer_test", "customer"),
        bearer("agent_test", "delivery_agent"),
      ]) {
        expect(
          (await api.put(url, { revision: 0, periods: [] }, req(unauthorized)))
            .status,
        ).toBe(401)
      }
      expect(
        (
          await api.put(
            `/partner/restaurants/${other}/opening-hours`,
            { revision: 0, periods: [] },
            req(token),
          )
        ).status,
      ).toBe(404)
      expect((await api.get(url, req())).status).toBe(401)
      expect(
        (await api.get(url, req(bearer("customer_test", "customer")))).status,
      ).toBe(401)
      expect(
        (await api.get(url, req(bearer("agent_test", "delivery_agent"))))
          .status,
      ).toBe(401)
      expect(
        (
          await api.get(
            `/partner/restaurants/${other}/opening-hours`,
            req(token),
          )
        ).status,
      ).toBe(404)
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 0,
        periods: [],
      })
      const periods = [{ weekday: 5, opens_at: 1020, closes_at: 120 }]
      expect(
        (await api.put(url, { revision: 0, periods }, req(token))).status,
      ).toBe(200)
      expect(
        (await api.put(url, { revision: 0, periods: [] }, req(token))).status,
      ).toBe(409)
      const invalid = await api.put(
        url,
        {
          revision: 1,
          periods: [...periods, { weekday: 6, opens_at: 60, closes_at: 600 }],
        },
        req(token),
      )
      expect(invalid.status).toBe(400)
      expect(invalid.data.problems).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ weekday: 6, period: 0, code: "overlap" }),
        ]),
      )
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 1,
        periods,
      })
      const service =
        getContainer().resolve<RestaurantModuleService>(RESTAURANT_MODULE)
      expect((await service.retrieveRestaurant(id)).is_open).toBe(false)
      expect(
        await service.listRestaurantHistoryEntries({ restaurant_id: id }),
      ).toHaveLength(0)
      expect(
        (await api.put(url, { revision: 1, periods: [] }, req(token))).status,
      ).toBe(200)
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 2,
        periods: [],
      })
      // A compensated save restores the week, but never overwrites a later save.
      const first = await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 2,
        periods,
      })
      await service.restoreOpeningHours(first.previous)
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 2,
        periods: [],
      })
      await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 2,
        periods,
      })
      const cleared = await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 3,
        periods: [],
      })
      await service.restoreOpeningHours(cleared.previous)
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 3,
        periods,
      })
      const second = await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 3,
        periods,
      })
      await service.restoreOpeningHours(second.previous)
      await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 3,
        periods: [],
      })
      await service.saveOpeningHours({
        restaurant_id: id,
        staff_id: staff,
        revision: 4,
        periods,
      })
      await service.restoreOpeningHours(second.previous)
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 5,
        periods,
      })
      // A failure after the transaction invokes workflow compensation.
      const locking = getContainer().resolve<{
        release: (...args: unknown[]) => Promise<unknown>
      }>(Modules.LOCKING)
      const failedRelease = jest
        .spyOn(locking, "release")
        .mockRejectedValueOnce(new Error("test lock release failure"))
      expect(
        (await api.put(url, { revision: 5, periods: [] }, req(token))).status,
      ).toBe(500)
      failedRelease.mockRestore()
      expect((await api.get(url, req(token))).data).toEqual({
        revision: 5,
        periods,
      })
      // Photo writes share the Restaurant service: a stale cover revision
      // cannot advance the cover or record a change.
      await expect(
        service.commitPhotoChange({
          restaurant_id: id,
          resource_id: id,
          kind: "cover",
          action: "remove",
          request_id: "stale-cover",
          actor_id: staff,
          revision: 999,
        }),
      ).rejects.toMatchObject({ code: "photo_stale" })
      await revokeRestaurantStaffWorkflow(getContainer()).run({
        input: { restaurant_id: id, staff_id: staff, revoked_by: "user_test" },
      })
      // Revocation between the workflow's authorization check and the write
      // is also fenced inside the transaction.
      await expect(
        service.saveOpeningHours({
          restaurant_id: id,
          staff_id: staff,
          revision: 5,
          periods: [],
        }),
      ).rejects.toMatchObject({ code: "staff_access_revoked" })
      expect(
        (await service.retrieveRestaurant(id)).opening_hours_revision,
      ).toBe(5)
      await expect(
        service.commitPhotoChange({
          restaurant_id: id,
          resource_id: id,
          kind: "cover",
          action: "remove",
          request_id: "revoked-cover",
          actor_id: staff,
          revision: 1,
        }),
      ).rejects.toMatchObject({ code: "staff_access_revoked" })
      expect((await api.get(url, req(token))).status).toBe(403)
      expect(
        (await api.put(url, { revision: 2, periods: [] }, req(token))).status,
      ).toBe(403)
    })
  },
})
