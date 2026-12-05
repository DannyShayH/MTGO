import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"
import OpeningHoursFeatureFlag from "../../src/feature-flags/opening-hours"
import ScheduledDeliveryFeatureFlag from "../../src/feature-flags/scheduled-delivery"

jest.setTimeout(240000)

medusaIntegrationTestRunner({
  dbName: "medusa_ci_scheduled_delivery_http",
  env: { JWT_SECRET: "ci-only-scheduled-delivery-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const setFlag = (key: string, value: boolean) =>
      getContainer()
        .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
        .setFlag(key, value)

    afterEach(() => {
      jest.useRealTimers()
      setFlag(ScheduledDeliveryFeatureFlag.key, false)
      setFlag(OpeningHoursFeatureFlag.key, false)
    })

    it("withholds the route when disabled and records an offered time at paid placement", async () => {
      const { customer, pizzeriaId } = harness.seeded()
      const { cartId } = await harness.reviewedCartOf(pizzeriaId)
      const path = `/store/carts/${cartId}/delivery-times`
      const off = await api.get(path, {
        headers: customer,
        validateStatus: () => true,
      })
      expect(off.status).toBe(404)
      setFlag(ScheduledDeliveryFeatureFlag.key, true)
      expect((await api.get(path, { headers: customer })).data.times).toEqual(
        [],
      )
      setFlag(OpeningHoursFeatureFlag.key, true)
      expect((await api.get(path, { headers: customer })).data.times).toEqual(
        [],
      )
      const { regionId } = harness.seeded()
      const emptyCart = (
        await api.post(
          "/store/carts",
          { region_id: regionId },
          { headers: customer },
        )
      ).data.cart.id
      expect(
        (
          await api.get(`/store/carts/${emptyCart}/delivery-times`, {
            headers: customer,
          })
        ).data.times,
      ).toEqual([])
      await harness.restaurants().createOpeningHoursPeriods({
        restaurant_id: pizzeriaId,
        weekday: 2,
        opens_at: 600,
        closes_at: 1200,
      })
      setFlag(OpeningHoursFeatureFlag.key, true)
      setFlag(ScheduledDeliveryFeatureFlag.key, true)
      jest.useFakeTimers({
        now: new Date("2026-12-01T09:00:00Z"),
        doNotFake: [
          "setTimeout",
          "clearTimeout",
          "setInterval",
          "clearInterval",
          "setImmediate",
          "clearImmediate",
          "nextTick",
          "queueMicrotask",
          "performance",
        ],
      })
      await harness
        .restaurants()
        .updateRestaurants({ id: pizzeriaId, is_open: false })
      expect((await api.get(path, { headers: customer })).data.times).toEqual(
        [],
      )
      await harness
        .restaurants()
        .updateRestaurants({ id: pizzeriaId, is_open: true, is_active: false })
      expect((await api.get(path, { headers: customer })).data.times).toEqual(
        [],
      )
      await harness
        .restaurants()
        .updateRestaurants({ id: pizzeriaId, is_active: true })
      const offered = await api.get(path, { headers: customer })
      expect(offered.data.times[0]).toEqual({
        at: "2026-12-01T10:00:00.000Z",
        label: "11:00",
      })
      const cart = (
        await api.get(`/store/carts/${cartId}`, { headers: customer })
      ).data.cart
      await api.post(
        `/store/carts/${cartId}`,
        {
          metadata: {
            ...cart.metadata,
            mtogo_checkout_review: {
              ...cart.metadata.mtogo_checkout_review,
              version: 2,
              requested_delivery_at: offered.data.times[0].at,
            },
          },
        },
        { headers: customer },
      )
      const order = (await harness.complete(cartId)).data.order
      expect(order.order_operation.requested_delivery_at).toBe(
        offered.data.times[0].at,
      )
      const progress = await harness.progress(customer, order.id)
      expect(progress.data.progress.requested_delivery_at).toBe(
        offered.data.times[0].at,
      )
      const detail = await api.get(`/store/orders/${order.id}`, {
        headers: customer,
      })
      expect(detail.data.order.requested_delivery_at).toBe(
        offered.data.times[0].at,
      )
      // The Admin Order page reads it through the link (#304).
      const { admin } = harness.seeded()
      const adminOrder = await api.get(
        `/admin/orders/${order.id}?fields=id,order_operation.requested_delivery_at`,
        { headers: admin },
      )
      expect(adminOrder.data.order.order_operation.requested_delivery_at).toBe(
        offered.data.times[0].at,
      )
    })

    it.each(["stale", "disabled", "closed", "outside_hours"])(
      "refuses a requested time (%s) before placing an Order",
      async (reason) => {
        const { customer, pizzeriaId } = harness.seeded()
        const { cartId } = await harness.reviewedCartOf(pizzeriaId)
        const period = await harness.restaurants().createOpeningHoursPeriods({
          restaurant_id: pizzeriaId,
          weekday: 2,
          opens_at: 600,
          closes_at: 1200,
        })
        setFlag(OpeningHoursFeatureFlag.key, true)
        setFlag(ScheduledDeliveryFeatureFlag.key, true)
        jest.useFakeTimers({
          now: new Date("2026-12-01T09:00:00Z"),
          doNotFake: [
            "setTimeout",
            "clearTimeout",
            "setInterval",
            "clearInterval",
            "setImmediate",
            "clearImmediate",
            "nextTick",
            "queueMicrotask",
            "performance",
          ],
        })
        const cart = (
          await api.get(`/store/carts/${cartId}`, { headers: customer })
        ).data.cart
        await api.post(
          `/store/carts/${cartId}`,
          {
            metadata: {
              ...cart.metadata,
              mtogo_checkout_review: {
                ...cart.metadata.mtogo_checkout_review,
                version: 2,
                requested_delivery_at: "2026-12-01T10:00:00.000Z",
              },
            },
          },
          { headers: customer },
        )
        if (reason === "disabled")
          setFlag(ScheduledDeliveryFeatureFlag.key, false)
        if (reason === "stale")
          jest.setSystemTime(new Date("2026-12-01T09:00:01Z"))
        if (reason === "closed")
          await harness
            .restaurants()
            .updateRestaurants({ id: pizzeriaId, is_open: false })
        // The Restaurant now opens at 11:00, and opening is exclusive.
        if (reason === "outside_hours")
          await harness
            .restaurants()
            .updateOpeningHoursPeriods({ id: period.id, opens_at: 660 })
        const result = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          { headers: customer, validateStatus: () => true },
        )
        expect(result.status).toBeGreaterThanOrEqual(400)
        expect(result.data.message).toBe("requested_delivery_time_unavailable")
        const current = (
          await api.get(`/store/carts/${cartId}`, { headers: customer })
        ).data.cart
        expect(current.completed_at).toBeNull()
        const orders = await api.get("/store/orders", { headers: customer })
        expect(orders.data.orders).toHaveLength(0)
        const { data: collections } = await getContainer()
          .resolve(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "cart",
            fields: ["payment_collection.payments.captured_at"],
            filters: { id: cartId },
          })
        const paymentCollection = (
          collections[0] as unknown as {
            payment_collection?: { payments?: { captured_at: string | null }[] }
          }
        ).payment_collection
        expect(
          paymentCollection?.payments?.some((payment) => payment.captured_at),
        ).not.toBe(true)
      },
    )

    it("places a version 2 as-soon-as-possible checkout with the flag off", async () => {
      const { customer, pizzeriaId } = harness.seeded()
      const { cartId } = await harness.reviewedCartOf(pizzeriaId)
      const cart = (
        await api.get(`/store/carts/${cartId}`, { headers: customer })
      ).data.cart
      await api.post(
        `/store/carts/${cartId}`,
        {
          metadata: {
            ...cart.metadata,
            mtogo_checkout_review: {
              ...cart.metadata.mtogo_checkout_review,
              version: 2,
              requested_delivery_at: null,
            },
          },
        },
        { headers: customer },
      )
      const order = (await harness.complete(cartId)).data.order
      expect(order.order_operation.requested_delivery_at).toBeNull()
      const adminOrder = await api.get(
        `/admin/orders/${order.id}?fields=id,order_operation.requested_delivery_at`,
        { headers: harness.seeded().admin },
      )
      expect(
        adminOrder.data.order.order_operation.requested_delivery_at,
      ).toBeNull()
    })
  },
})
