import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import {
  ContainerRegistrationKeys,
  generateJwtToken,
  Modules,
} from "@medusajs/framework/utils"
import { ExecArgs } from "@medusajs/framework/types"
import {
  createApiKeysWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createStockLocationsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"
import { RESTAURANT_MODULE } from "../../src/modules/restaurant"
import type RestaurantModuleService from "../../src/modules/restaurant/service"
import register from "../../src/modules/postal-code/data/postal-codes.json"
import { syncPostalCodeRegisterWorkflow } from "../../src/workflows/postal-codes"
import {
  ensureMenuCommerceSetupWorkflow,
  readPublishedMenu,
} from "../../src/workflows/menu"
import { ensureDenmarkRegionWorkflow } from "../../src/workflows/regions/ensure-denmark-region"
import { validateReviewedBasket } from "../../src/workflows/hooks/restaurant-basket"
import { REVIEWED_CART_FIELDS } from "../../src/workflows/carts/review-basket"
import seedDemoMenu from "../../src/scripts/seed-demo-menu"
import menuDelivery from "../../src/migration-scripts/menu-delivery"

jest.setTimeout(120000)

const restaurant = (name: string, street: string) => ({
  name,
  address_street: street,
  address_postal_code: "2200",
  address_city: "København N",
  contact_phone: "+45 12 34 56 78",
  contact_email: "kontakt@restaurant.example",
})

medusaIntegrationTestRunner({
  dbName: "medusa_ci_restaurant_basket_http",
  env: { JWT_SECRET: "ci-only-basket-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer }) => {
    let admin: { authorization: string }
    let store: { "x-publishable-api-key": string }
    let regionId: string
    let pizzeriaId: string
    let burgerId: string
    let pizzaVariant: string
    let burgerVariant: string
    let pizzaProduct: string

    const seed = async (id: string) => {
      await seedDemoMenu({
        container: getContainer(),
        args: [id],
      } as ExecArgs)
      const [category] = await readPublishedMenu(getContainer(), id)
      return category.dishes[0]
    }
    const newCart = async () =>
      (
        await api.post(
          "/store/carts",
          { region_id: regionId },
          { headers: store },
        )
      ).data.cart.id as string
    const addLine = (
      cartId: string,
      variant_id: string,
      metadata?: Record<string, unknown>,
    ) =>
      api.post(
        `/store/carts/${cartId}/line-items`,
        { variant_id, quantity: 1, metadata },
        { headers: store, validateStatus: () => true },
      )
    const cartData = async (cartId: string) => {
      const { data } = await getContainer()
        .resolve(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "cart",
          fields: REVIEWED_CART_FIELDS,
          filters: { id: cartId },
        })
      return data[0]
    }
    const review = async (cartId: string) => {
      try {
        await validateReviewedBasket(getContainer(), await cartData(cartId))
        return null
      } catch (error) {
        return error as Error & { type?: string }
      }
    }

    beforeEach(async () => {
      const container = getContainer()
      await syncPostalCodeRegisterWorkflow(container).run({
        input: { postal_codes: register.postal_codes },
      })
      const user = await container
        .resolve(Modules.USER)
        .createUsers({ email: "operator@example.test" })
      admin = {
        authorization: `Bearer ${generateJwtToken(
          { actor_id: user.id, actor_type: "user", auth_identity_id: "auth" },
          {
            secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
              .projectConfig.http.jwtSecret,
            expiresIn: "1h",
          },
        )}`,
      }
      const setup = await ensureMenuCommerceSetupWorkflow(container).run({
        input: undefined,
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
        input: { id: key.id, add: [setup.result.sales_channel_id] },
      })
      store = { "x-publishable-api-key": key.token }
      // The starter puts Denmark in a EUR region, where DKK dishes have no price.
      await createRegionsWorkflow(container).run({
        input: {
          regions: [
            { name: "Europe", currency_code: "eur", countries: ["dk", "se"] },
          ],
        },
      })
      await ensureDenmarkRegionWorkflow(container).run({ input: undefined })
      await ensureDenmarkRegionWorkflow(container).run({ input: undefined })
      const { regions } = (
        await api.get("/store/regions?fields=id,currency_code,*countries", {
          headers: store,
        })
      ).data
      regionId = regions.find(
        ({ countries }: { countries: { iso_2: string }[] }) =>
          countries.some(({ iso_2 }) => iso_2 === "dk"),
      ).id
      pizzeriaId = (
        await api.post(
          "/admin/restaurants",
          restaurant("Pizzeria Nørrebro", "Nørrebrogade 1"),
          { headers: admin },
        )
      ).data.restaurant.id
      burgerId = (
        await api.post(
          "/admin/restaurants",
          restaurant("Burgerbaren", "Nørrebrogade 2"),
          { headers: admin },
        )
      ).data.restaurant.id
      const pizza = await seed(pizzeriaId)
      pizzaVariant = pizza.variant_id
      pizzaProduct = pizza.id
      burgerVariant = (await seed(burgerId)).variant_id
    })

    it("adds dishes of one Restaurant and refuses a dish from another without changing the basket", async () => {
      const cartId = await newCart()
      expect((await addLine(cartId, pizzaVariant)).status).toBe(200)
      expect((await addLine(cartId, pizzaVariant)).status).toBe(200)

      const other = await addLine(cartId, burgerVariant)
      expect(other.status).toBe(400)
      expect(other.data.code).toBe("basket_other_restaurant")
      expect(other.data).toMatchObject({
        current_restaurant_id: pizzeriaId,
        requested_restaurant_id: burgerId,
      })

      const { items } = await cartData(cartId)
      expect(items.map(({ variant_id }: any) => variant_id)).toEqual([
        pizzaVariant,
      ])
    })

    it("keeps Denmark in one DKK region and the other countries in the starter region", async () => {
      const { regions } = (
        await api.get("/store/regions?fields=currency_code,*countries", {
          headers: store,
        })
      ).data
      const codes = (currency: string) =>
        regions
          .filter((region: any) => region.currency_code === currency)
          .flatMap((region: any) => region.countries.map((c: any) => c.iso_2))
      expect(codes("dkk")).toEqual(["dk"])
      expect(codes("eur")).toEqual(["se"])
    })

    it("lets an emptied basket start with another Restaurant", async () => {
      const cartId = await newCart()
      const added = await addLine(cartId, pizzaVariant)
      await api.delete(
        `/store/carts/${cartId}/line-items/${added.data.cart.items[0].id}`,
        { headers: store },
      )
      expect((await addLine(cartId, burgerVariant)).status).toBe(200)
    })

    it("refuses a Product that is not a Restaurant dish", async () => {
      const container = getContainer()
      const setup = await ensureMenuCommerceSetupWorkflow(container).run({
        input: undefined,
      })
      const {
        result: [product],
      } = await createProductsWorkflow(container).run({
        input: {
          products: [
            {
              title: "Starter shirt",
              status: "published",
              shipping_profile_id: setup.result.shipping_profile_id,
              sales_channels: [{ id: setup.result.sales_channel_id }],
              options: [{ title: "Size", values: ["M"] }],
              variants: [
                {
                  title: "M",
                  options: { Size: "M" },
                  manage_inventory: false,
                  prices: [{ amount: 100, currency_code: "dkk" }],
                },
              ],
            },
          ],
        },
      })
      const cartId = await newCart()
      const refused = await addLine(cartId, product.variants[0].id)
      expect(refused.status).toBe(400)
      expect(refused.data.code).toBe("basket_not_a_dish")
      expect((await cartData(cartId)).items).toHaveLength(0)
    })

    describe("review before payment", () => {
      const dishOf = async (id: string) =>
        (await readPublishedMenu(getContainer(), id))[0].dishes[0]
      const reviewedCart = async () => {
        const dish = await dishOf(pizzeriaId)
        const cartId = await newCart()
        await addLine(cartId, pizzaVariant, {
          mtogo_dish: { revision: dish.revision, price: dish.price.amount },
        })
        await api.post(
          `/store/carts/${cartId}`,
          {
            shipping_address: {
              first_name: "Ada",
              last_name: "Lovelace",
              address_1: "Testvej 1",
              postal_code: "2200",
              city: "København N",
              country_code: "dk",
              phone: "+45 12 34 56 78",
            },
          },
          { headers: store },
        )
        return cartId
      }
      const activateAndOpen = async (id: string, open = true) => {
        await api.post(
          `/admin/restaurants/${id}/commercial-terms`,
          { terms_version: "common_mvp_v1" },
          { headers: admin },
        )
        await api.post(
          `/admin/restaurants/${id}/delivery-area-postal-codes`,
          { postal_code: "2200" },
          { headers: admin },
        )
        await getContainer()
          .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
          .updateRestaurants({ id, is_active: true, is_open: open })
      }

      it("accepts an unchanged basket from an active, open, serving Restaurant", async () => {
        await activateAndOpen(pizzeriaId)
        expect(await review(await reviewedCart())).toBeNull()
      })

      it("stops a basket whose dish changed since it was added and names the dish", async () => {
        await activateAndOpen(pizzeriaId)
        const cartId = await reviewedCart()
        const stale = await newCart()
        await addLine(stale, pizzaVariant, {
          mtogo_dish: { revision: 0, price: 1 },
        })
        const error = await review(stale)
        expect(error?.message).toBe("basket_review_required")
        expect(error).toMatchObject({
          response_fields: {
            issues: [{ code: "dish_changed", variant_id: pizzaVariant }],
          },
        })
        expect(await review(cartId)).toBeNull()
      })

      it("stops a basket without a recorded dish snapshot", async () => {
        await activateAndOpen(pizzeriaId)
        const cartId = await newCart()
        await addLine(cartId, pizzaVariant)
        expect((await review(cartId))?.message).toBe("basket_review_required")
      })

      it("stops submission for a closed or unserved Restaurant before payment", async () => {
        await activateAndOpen(pizzeriaId, false)
        const cartId = await reviewedCart()
        expect(await review(cartId)).toMatchObject({
          response_fields: {
            issues: [
              {
                code: "restaurant_not_receiving_orders",
                reason: "restaurant_closed",
              },
            ],
          },
        })
      })

      describe("the address step (#272)", () => {
        const saveAddress = (cartId: string, postal_code: string) =>
          api.post(
            `/store/carts/${cartId}`,
            {
              shipping_address: {
                first_name: "Ada",
                last_name: "Lovelace",
                address_1: "Testvej 1",
                postal_code,
                city: "København",
                country_code: "dk",
                phone: "+45 12 34 56 78",
              },
            },
            { headers: store, validateStatus: () => true },
          )
        const servingTwoPostcodes = async (open = true) => {
          await activateAndOpen(pizzeriaId, open)
          await api.post(
            `/admin/restaurants/${pizzeriaId}/delivery-area-postal-codes`,
            { postal_code: "2300" },
            { headers: admin },
          )
        }

        it("refuses an unserved postcode, names it and the Restaurant, and keeps the previous address", async () => {
          await servingTwoPostcodes()
          const cartId = await reviewedCart()

          const refused = await saveAddress(cartId, "2100")
          expect(refused.status).toBe(400)
          expect(refused.data).toMatchObject({
            code: "basket_destination_not_served",
            postal_code: "2100",
            restaurant_id: pizzeriaId,
          })
          expect((await cartData(cartId)).shipping_address?.postal_code).toBe(
            "2200",
          )
        })

        it("saves a served postcode as before", async () => {
          await servingTwoPostcodes()
          const cartId = await reviewedCart()

          const saved = await saveAddress(cartId, "2300")
          expect(saved.status).toBe(200)
          expect(saved.data.cart.shipping_address.postal_code).toBe("2300")
        })

        it("refuses markup in a name or billing address, naming the field, and keeps the previous address", async () => {
          await servingTwoPostcodes()
          const cartId = await reviewedCart()

          const name = await api.post(
            `/store/carts/${cartId}`,
            { shipping_address: { first_name: "<script>alert(1)</script>" } },
            { headers: store, validateStatus: () => true },
          )
          expect(name.status).toBe(400)
          expect(name.data).toMatchObject({
            code: "customer_address_name_invalid",
            field: "first_name",
          })
          const billing = await api.post(
            `/store/carts/${cartId}`,
            { billing_address: { company: "<b>Firma</b>" } },
            { headers: store, validateStatus: () => true },
          )
          expect(billing.data).toMatchObject({
            code: "customer_address_details_invalid",
            field: "company",
          })
          const { data } = await getContainer()
            .resolve(ContainerRegistrationKeys.QUERY)
            .graph({
              entity: "cart",
              fields: [
                "shipping_address.first_name",
                "billing_address.company",
              ],
              filters: { id: cartId },
            })
          expect(data[0]).toMatchObject({
            shipping_address: { first_name: "Ada" },
          })
          expect(data[0].billing_address?.company ?? "").toBe("")
        })

        it("refuses an unsafe address when a cart is created with one", async () => {
          const created = await api.post(
            "/store/carts",
            {
              region_id: regionId,
              shipping_address: { city: "<img src=x onerror=alert(1)>" },
            },
            { headers: store, validateStatus: () => true },
          )
          expect(created.status).toBe(400)
          expect(created.data).toMatchObject({
            code: "customer_address_city_invalid",
            field: "city",
          })
        })

        it("does not check an empty basket", async () => {
          await servingTwoPostcodes()
          const cartId = await newCart()

          expect((await saveAddress(cartId, "2100")).status).toBe(200)
        })
      })

      it("captures one DKK payment and returns a protected Restaurant Order with reviewed facts", async () => {
        await activateAndOpen(pizzeriaId)
        const container = getContainer()
        const {
          result: [location],
        } = await createStockLocationsWorkflow(container).run({
          input: {
            locations: [
              {
                name: "Restaurant delivery test",
                address: {
                  city: "København",
                  country_code: "DK",
                  address_1: "",
                },
              },
            ],
          },
        })
        const fulfillment = container.resolve(Modules.FULFILLMENT)
        const set = await fulfillment.createFulfillmentSets({
          name: "Restaurant delivery test",
          type: "shipping",
          service_zones: [
            {
              name: "Denmark",
              geo_zones: [{ country_code: "dk", type: "country" }],
            },
          ],
        })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
          [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
        })
        await container.resolve(ContainerRegistrationKeys.LINK).create({
          [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
          [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
        })
        await menuDelivery({ container })
        await menuDelivery({ container })

        const email = "purchase-owner@example.test"
        const password = "purchase-test-password"
        const registration = await api.post(
          "/auth/customer/customer-emailpass/register",
          { email, password },
        )
        const identityId = JSON.parse(
          Buffer.from(
            registration.data.token.split(".")[1],
            "base64url",
          ).toString(),
        ).auth_identity_id
        const auth = container.resolve(Modules.AUTH)
        const verification = await auth.requestAuthVerification({
          auth_identity_id: identityId,
          entity_id: email,
          entity_type: "email",
          code_provider: "token",
        })
        await auth.confirmAuthVerification({
          code: verification.code!,
          code_provider: "token",
        })
        const created = await api.post(
          "/store/customers",
          { email },
          {
            headers: {
              ...store,
              authorization: `Bearer ${registration.data.token}`,
            },
          },
        )
        const login = await api.post("/auth/customer/customer-emailpass", {
          email,
          password,
        })
        const owner = {
          ...store,
          authorization: `Bearer ${login.data.token}`,
        }
        const cartId = (
          await api.post(
            "/store/carts",
            { region_id: regionId },
            { headers: owner },
          )
        ).data.cart.id
        const dish = await dishOf(pizzeriaId)
        await api.post(
          `/store/carts/${cartId}/line-items`,
          {
            variant_id: pizzaVariant,
            quantity: 2,
            metadata: {
              mtogo_dish: { revision: dish.revision, price: dish.price.amount },
            },
          },
          { headers: owner },
        )
        const address = {
          first_name: "Ada",
          last_name: "Lovelace",
          address_1: "Testvej 1",
          address_2: "",
          company: "",
          postal_code: "2200",
          city: "København N",
          province: "",
          country_code: "dk",
          phone: "+45 12 34 56 78",
        }
        await api.post(
          `/store/carts/${cartId}`,
          {
            email,
            shipping_address: address,
            billing_address: address,
            locale: "da",
            metadata: {
              mtogo_checkout_review: {
                version: 1,
                customer_id: created.data.customer.id,
                destination: address,
                contact: {
                  first_name: address.first_name,
                  last_name: address.last_name,
                  phone: address.phone,
                  email,
                },
                order_language: "da",
                reviewed_at: new Date().toISOString(),
              },
            },
          },
          { headers: owner },
        )
        const { data: options } = await api.get(
          `/store/shipping-options?cart_id=${cartId}`,
          { headers: owner },
        )
        const delivery = options.shipping_options.find(
          ({ name }: { name: string }) => name === "MTOGO delivery included",
        )
        expect(delivery?.amount).toBe(0)
        await api.post(
          `/store/carts/${cartId}/shipping-methods`,
          { option_id: delivery.id },
          { headers: owner },
        )
        const collection = await api.post(
          "/store/payment-collections",
          { cart_id: cartId },
          { headers: owner },
        )
        const sessionResponse = await api.post(
          `/store/payment-collections/${collection.data.payment_collection.id}/payment-sessions`,
          { provider_id: "pp_system_default" },
          { headers: owner },
        )
        const collectionId = collection.data.payment_collection.id
        const [session] =
          sessionResponse.data.payment_collection.payment_sessions
        const payments = container.resolve(Modules.PAYMENT)
        // A session that disagrees with the cart total is refused before any charge.
        await payments.updatePaymentSession({
          id: session.id,
          data: {},
          amount: dish.price.amount,
          currency_code: "dkk",
        })
        const mismatch = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          { headers: owner, validateStatus: () => true },
        )
        expect(mismatch.status).toBe(400)
        expect(mismatch.data).toMatchObject({
          code: "basket_review_required",
          issues: [
            { code: "amount_not_allowed", reason: "payment_amount_mismatch" },
          ],
        })
        expect(
          (await api.get("/store/orders", { headers: owner })).data.orders,
        ).toHaveLength(0)
        // A stale collection is refreshed and re-offered, then verified again.
        await payments.updatePaymentCollections(
          { id: collectionId },
          { amount: dish.price.amount },
        )
        const completed = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          { headers: owner },
        )
        expect(completed.data.type).toBe("order")
        const order = completed.data.order
        expect(order.customer_id).toBe(created.data.customer.id)
        expect(order.restaurant.id).toBe(pizzeriaId)
        expect(order.currency_code).toBe("dkk")
        expect(Number(order.total)).toBe(dish.price.amount * 2)
        expect(Number(order.shipping_total)).toBe(0)
        expect(order.metadata.mtogo_order_state).toBeUndefined()
        expect(order.order_operation.placed_at).toBeTruthy()
        expect(order.metadata.mtogo_checkout_review).toMatchObject({
          destination: address,
          order_language: "da",
        })
        expect(order.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              quantity: 2,
              unit_price: dish.price.amount,
            }),
          ]),
        )
        expect(
          order.payment_collections[0].payments[0].captured_at,
        ).toBeTruthy()
        expect(Number(order.payment_collections[0].payments[0].amount)).toBe(
          dish.price.amount * 2,
        )
        const history = await api.get("/store/orders", { headers: owner })
        expect(history.data.count).toBe(1)
        expect(history.data.orders.map((o: { id: string }) => o.id)).toEqual([
          order.id,
        ])
        const exportAttempt = await api.post(
          "/admin/orders/export",
          {},
          { headers: admin, validateStatus: () => true },
        )
        expect(exportAttempt.data.code).toBe("order_export_unavailable")

        const ownRead = await api.get(`/store/orders/${order.id}`, {
          headers: owner,
        })
        expect(ownRead.data.order.id).toBe(order.id)
        const originalTitle = ownRead.data.order.items[0].title
        await container.resolve(Modules.PRODUCT).updateProducts(pizzaProduct, {
          title: "Changed after purchase",
        })
        await container
          .resolve(Modules.CUSTOMER)
          .updateCustomers(created.data.customer.id, {
            first_name: "Changed",
            last_name: "Later",
          })
        const historical = await api.get(`/store/orders/${order.id}`, {
          headers: owner,
          params: { fields: "+metadata,*shipping_address,*items" },
        })
        expect(historical.data.order.items[0].title).toBe(originalTitle)
        expect(
          historical.data.order.metadata.mtogo_checkout_review.contact,
        ).toMatchObject({
          first_name: "Ada",
          last_name: "Lovelace",
          email,
        })
        expect(historical.data.order.shipping_address).toMatchObject(address)
        const outsider = await api.get(`/store/orders/${order.id}`, {
          headers: store,
          validateStatus: () => true,
        })
        expect(outsider.status).toBe(401)
        const otherEmail = "purchase-other@example.test"
        const otherRegistration = await api.post(
          "/auth/customer/customer-emailpass/register",
          { email: otherEmail, password },
        )
        const otherIdentityId = JSON.parse(
          Buffer.from(
            otherRegistration.data.token.split(".")[1],
            "base64url",
          ).toString(),
        ).auth_identity_id
        const otherVerification = await auth.requestAuthVerification({
          auth_identity_id: otherIdentityId,
          entity_id: otherEmail,
          entity_type: "email",
          code_provider: "token",
        })
        await auth.confirmAuthVerification({
          code: otherVerification.code!,
          code_provider: "token",
        })
        await api.post(
          "/store/customers",
          { email: otherEmail },
          {
            headers: {
              ...store,
              authorization: `Bearer ${otherRegistration.data.token}`,
            },
          },
        )
        const otherLogin = await api.post("/auth/customer/customer-emailpass", {
          email: otherEmail,
          password,
        })
        const foreign = await api.get(`/store/orders/${order.id}`, {
          headers: {
            ...store,
            authorization: `Bearer ${otherLogin.data.token}`,
          },
          validateStatus: () => true,
        })
        expect(foreign.status).toBe(404)
        await container
          .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
          .updateRestaurants({ id: pizzeriaId, is_open: false })
        const retried = await api.post(
          `/store/carts/${cartId}/complete`,
          {},
          { headers: owner },
        )
        expect(retried.data.order.id).toBe(order.id)
        expect(
          retried.data.order.metadata.mtogo_checkout_review.destination,
        ).toEqual(address)
      })

      describe("a second Order at another Restaurant (#252)", () => {
        /** One delivery option that serves Denmark, as staging has. */
        const setUpDelivery = async () => {
          const container = getContainer()
          const {
            result: [location],
          } = await createStockLocationsWorkflow(container).run({
            input: {
              locations: [
                {
                  name: "Restaurant delivery test",
                  address: {
                    city: "København",
                    country_code: "DK",
                    address_1: "",
                  },
                },
              ],
            },
          })
          const set = await container
            .resolve(Modules.FULFILLMENT)
            .createFulfillmentSets({
              name: "Restaurant delivery test",
              type: "shipping",
              service_zones: [
                {
                  name: "Denmark",
                  geo_zones: [{ country_code: "dk", type: "country" }],
                },
              ],
            })
          const link = container.resolve(ContainerRegistrationKeys.LINK)
          await link.create({
            [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
            [Modules.FULFILLMENT]: { fulfillment_set_id: set.id },
          })
          await link.create({
            [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
            [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" },
          })
          await menuDelivery({ container })
        }
        /** A registered, verified Customer signed in as the storefront signs in. */
        const signedInCustomer = async (email: string) => {
          const password = "second-order-password"
          const registration = await api.post(
            "/auth/customer/customer-emailpass/register",
            { email, password },
          )
          const auth = getContainer().resolve(Modules.AUTH)
          const verification = await auth.requestAuthVerification({
            auth_identity_id: JSON.parse(
              Buffer.from(
                registration.data.token.split(".")[1],
                "base64url",
              ).toString(),
            ).auth_identity_id,
            entity_id: email,
            entity_type: "email",
            code_provider: "token",
          })
          await auth.confirmAuthVerification({
            code: verification.code!,
            code_provider: "token",
          })
          const created = await api.post(
            "/store/customers",
            { email },
            {
              headers: {
                ...store,
                authorization: `Bearer ${registration.data.token}`,
              },
            },
          )
          const login = await api.post("/auth/customer/customer-emailpass", {
            email,
            password,
          })
          return {
            id: created.data.customer.id as string,
            email,
            headers: { ...store, authorization: `Bearer ${login.data.token}` },
          }
        }
        const address = {
          first_name: "Ada",
          last_name: "Lovelace",
          address_1: "Testvej 1",
          address_2: "",
          company: "",
          postal_code: "2200",
          city: "København N",
          province: "",
          country_code: "dk",
          phone: "+45 12 34 56 78",
        }
        type Customer = Awaited<ReturnType<typeof signedInCustomer>>
        /** Adds one dish as the menu does (`lib/data/basket.ts`). */
        const addDish = async (
          { headers }: Customer,
          cartId: string,
          restaurantId: string,
          variantId: string,
        ) => {
          const dish = await dishOf(restaurantId)
          await api.post(
            `/store/carts/${cartId}/line-items`,
            {
              variant_id: variantId,
              quantity: 1,
              metadata: {
                mtogo_dish: {
                  revision: dish.revision,
                  price: dish.price.amount,
                },
                mtogo_restaurant_id: restaurantId,
              },
            },
            { headers },
          )
        }
        /**
         * Walks address, delivery and payment the way the storefront does
         * (`lib/data/cart.ts`), up to the pay button.
         */
        const reviewedAddress = (customer: Customer, postal_code = "2200") => ({
          email: customer.email,
          shipping_address: { ...address, postal_code },
          billing_address: { ...address, postal_code },
          locale: "da",
          metadata: {
            mtogo_checkout_review: {
              version: 1,
              customer_id: customer.id,
              destination: { ...address, postal_code },
              contact: {
                first_name: address.first_name,
                last_name: address.last_name,
                phone: address.phone,
                email: customer.email,
              },
              order_language: "da",
              reviewed_at: "2026-11-26T12:00:00.000Z",
            },
          },
        })
        /** The address step in one call, as the storefront saves it (#285). */
        const saveCheckoutAddress = (
          customer: Customer,
          cartId: string,
          postal_code = "2200",
          headers: object = customer.headers,
        ) =>
          api.post(
            `/store/carts/${cartId}/checkout-address`,
            reviewedAddress(customer, postal_code),
            { headers, validateStatus: () => true },
          )
        const reachPayment = async (customer: Customer, cartId: string) => {
          const saved = await saveCheckoutAddress(customer, cartId)
          expect(saved.status).toBe(200)
          await startPayment(customer, cartId)
        }
        /** The payment step: a session for the cart's current total. */
        const startPayment = async ({ headers }: Customer, cartId: string) => {
          const collection = await api.post(
            "/store/payment-collections",
            { cart_id: cartId },
            { headers },
          )
          await api.post(
            `/store/payment-collections/${collection.data.payment_collection.id}/payment-sessions`,
            { provider_id: "pp_system_default" },
            { headers },
          )
        }
        const newOwnedCart = async ({ headers }: Customer) =>
          (await api.post("/store/carts", { region_id: regionId }, { headers }))
            .data.cart.id as string
        const complete = ({ headers }: Customer, cartId: string) =>
          api.post(
            `/store/carts/${cartId}/complete`,
            {},
            { headers, validateStatus: () => true },
          )

        describe("POST /store/carts/:id/checkout-address (#285)", () => {
          it("saves the address and the included delivery in one call, so the cart is ready for payment", async () => {
            await activateAndOpen(pizzeriaId)
            await setUpDelivery()
            const customer = await signedInCustomer("address-step@example.test")
            const cartId = await newOwnedCart(customer)
            await addDish(customer, cartId, pizzeriaId, pizzaVariant)

            const saved = await saveCheckoutAddress(customer, cartId)
            expect(saved.status).toBe(200)
            expect(saved.data).toEqual({ delivery_included: true })
            const { cart } = (
              await api.get(
                `/store/carts/${cartId}?fields=+shipping_methods.name,+shipping_methods.amount,+metadata`,
                { headers: customer.headers },
              )
            ).data
            expect(cart.shipping_address).toMatchObject({
              postal_code: "2200",
              first_name: "Ada",
            })
            expect(cart.email).toBe(customer.email)
            expect(cart.metadata.mtogo_checkout_review.customer_id).toBe(
              customer.id,
            )
            expect(cart.shipping_methods).toEqual([
              expect.objectContaining({
                name: "MTOGO delivery included",
                amount: 0,
              }),
            ])

            // Saving the address again keeps one delivery method.
            expect((await saveCheckoutAddress(customer, cartId)).status).toBe(
              200,
            )
            const again = (
              await api.get(`/store/carts/${cartId}`, {
                headers: customer.headers,
              })
            ).data.cart
            expect(again.shipping_methods).toHaveLength(1)
            await startPayment(customer, cartId)
            expect((await complete(customer, cartId)).data.type).toBe("order")
          })

          it("refuses an unserved postcode as the address step does (#272), keeping the cart without an address or delivery", async () => {
            await activateAndOpen(pizzeriaId)
            await setUpDelivery()
            const customer = await signedInCustomer("unserved@example.test")
            const cartId = await newOwnedCart(customer)
            await addDish(customer, cartId, pizzeriaId, pizzaVariant)

            const refused = await saveCheckoutAddress(customer, cartId, "2100")
            expect(refused.status).toBe(400)
            expect(refused.data).toMatchObject({
              code: "basket_destination_not_served",
              postal_code: "2100",
              restaurant_id: pizzeriaId,
            })
            const { cart } = (
              await api.get(`/store/carts/${cartId}`, {
                headers: customer.headers,
              })
            ).data
            expect(cart.shipping_address?.postal_code ?? null).toBeNull()
            expect(cart.shipping_methods ?? []).toEqual([])
          })

          it("saves the address without a delivery method when the included delivery is not set up", async () => {
            await activateAndOpen(pizzeriaId)
            const customer = await signedInCustomer("no-delivery@example.test")
            const cartId = await newOwnedCart(customer)
            await addDish(customer, cartId, pizzeriaId, pizzaVariant)

            const saved = await saveCheckoutAddress(customer, cartId)
            expect(saved.status).toBe(200)
            expect(saved.data).toEqual({ delivery_included: false })
          })

          it("refuses a signed-out visitor and another Customer's cart without changing it", async () => {
            await activateAndOpen(pizzeriaId)
            await setUpDelivery()
            const owner = await signedInCustomer("owner@example.test")
            const other = await signedInCustomer("other@example.test")
            const cartId = await newOwnedCart(owner)
            await addDish(owner, cartId, pizzeriaId, pizzaVariant)

            const anonymous = await saveCheckoutAddress(
              owner,
              cartId,
              "2200",
              store,
            )
            expect(anonymous.status).toBe(401)
            const foreign = await saveCheckoutAddress(
              owner,
              cartId,
              "2200",
              other.headers,
            )
            expect(foreign.status).toBe(401)
            const { cart } = (
              await api.get(`/store/carts/${cartId}`, {
                headers: owner.headers,
              })
            ).data
            expect(cart.shipping_address?.postal_code ?? null).toBeNull()
          })
        })

        it("places the next Order at another Restaurant after a completed one", async () => {
          await activateAndOpen(pizzeriaId)
          await activateAndOpen(burgerId)
          await setUpDelivery()
          const customer = await signedInCustomer("second-order@example.test")

          const firstCart = await newOwnedCart(customer)
          await addDish(customer, firstCart, pizzeriaId, pizzaVariant)
          await reachPayment(customer, firstCart)
          expect((await complete(customer, firstCart)).data.type).toBe("order")
          const secondCart = await newOwnedCart(customer)
          await addDish(customer, secondCart, burgerId, burgerVariant)
          await reachPayment(customer, secondCart)
          const second = await complete(customer, secondCart)

          expect(second.data).toMatchObject({ type: "order" })
          expect(second.data.order.restaurant.id).toBe(burgerId)
        })

        it("pays for a basket switched to another Restaurant after reaching payment", async () => {
          await activateAndOpen(pizzeriaId)
          await activateAndOpen(burgerId)
          await setUpDelivery()
          const customer = await signedInCustomer("switched@example.test")
          const cartId = await newOwnedCart(customer)
          await addDish(customer, cartId, pizzeriaId, pizzaVariant)
          await reachPayment(customer, cartId)

          // The Customer clears the basket for another Restaurant's dish.
          const { cart } = (
            await api.get(`/store/carts/${cartId}`, {
              headers: customer.headers,
            })
          ).data
          for (const item of cart.items)
            await api.delete(`/store/carts/${cartId}/line-items/${item.id}`, {
              headers: customer.headers,
            })
          await addDish(customer, cartId, burgerId, burgerVariant)
          const switched = (
            await api.get(`/store/carts/${cartId}`, {
              headers: customer.headers,
              params: {
                fields:
                  "+total,*shipping_methods,*payment_collection.payment_sessions",
              },
            })
          ).data.cart
          // The checkout opens at the step the cart reached.
          if (!switched.payment_collection?.payment_sessions?.length)
            await startPayment(customer, cartId)
          const paid = await complete(customer, cartId)

          expect(paid.data).toMatchObject({ type: "order" })
          expect(paid.data.order.restaurant.id).toBe(burgerId)
        })

        it("saves a served address for a closed Restaurant, which placement still refuses (#272)", async () => {
          await activateAndOpen(pizzeriaId, false)
          await setUpDelivery()
          const customer = await signedInCustomer("closed@example.test")
          const cartId = await newOwnedCart(customer)
          await addDish(customer, cartId, pizzeriaId, pizzaVariant)

          await reachPayment(customer, cartId)
          expect((await cartData(cartId)).shipping_address?.postal_code).toBe(
            "2200",
          )
          const placed = await complete(customer, cartId)

          expect(placed.status).toBe(400)
          expect(placed.data).toMatchObject({
            code: "basket_review_required",
            issues: [
              {
                code: "restaurant_not_receiving_orders",
                reason: "restaurant_closed",
              },
            ],
          })
        })
      })

      describe("GET /store/carts/:id/basket-review", () => {
        const customerHeaders = async (email: string) => {
          const container = getContainer()
          const [customer] = await container
            .resolve(Modules.CUSTOMER)
            .createCustomers([{ email }])
          // A token needs the isolated Customer identity the sign-in creates.
          const identity = await container
            .resolve(Modules.AUTH)
            .createAuthIdentities({
              provider_identities: [
                { provider: "customer-emailpass", entity_id: email },
              ],
              app_metadata: { customer_id: customer.id },
            })
          const token = generateJwtToken(
            {
              actor_id: customer.id,
              actor_type: "customer",
              auth_identity_id: identity.id,
              auth_provider: "customer-emailpass",
            },
            {
              secret: container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
                .projectConfig.http.jwtSecret,
              expiresIn: "1h",
            },
          )
          return {
            id: customer.id,
            headers: { ...store, authorization: `Bearer ${token}` },
          }
        }
        const ownedStaleCart = async (customerId: string) => {
          const cartId = await newCart()
          await addLine(cartId, pizzaVariant, {
            mtogo_dish: { revision: 0, price: 1 },
          })
          await getContainer()
            .resolve(Modules.CART)
            .updateCarts([{ id: cartId, customer_id: customerId }])
          return cartId
        }

        it("refuses completion for a Customer whose email is not verified", async () => {
          await activateAndOpen(pizzeriaId)
          const owner = await customerHeaders("unverified@example.test")
          const cartId = await ownedStaleCart(owner.id)
          const refused = await api.post(
            `/store/carts/${cartId}/complete`,
            {},
            { headers: owner.headers, validateStatus: () => true },
          )
          expect(refused.status).toBe(403)
          expect(refused.data.code).toBe("customer_email_verification_required")
          expect(
            (await api.get("/store/orders", { headers: owner.headers })).data
              .orders,
          ).toHaveLength(0)
        })

        it("names a changed dish with its current facts and keeps the basket", async () => {
          await activateAndOpen(pizzeriaId)
          const owner = await customerHeaders("owner@example.test")
          const cartId = await ownedStaleCart(owner.id)
          const dish = await dishOf(pizzeriaId)

          const { status, data } = await api.get(
            `/store/carts/${cartId}/basket-review`,
            { headers: owner.headers },
          )

          expect(status).toBe(200)
          expect(data).toEqual({
            restaurant_id: pizzeriaId,
            issues: [
              {
                code: "dish_changed",
                variant_id: pizzaVariant,
                revision: dish.revision,
                price: dish.price.amount,
              },
            ],
          })
          expect((await cartData(cartId)).items).toHaveLength(1)
        })

        it("refuses an anonymous caller and another Customer", async () => {
          const owner = await customerHeaders("owner@example.test")
          const stranger = await customerHeaders("stranger@example.test")
          const cartId = await ownedStaleCart(owner.id)
          const url = `/store/carts/${cartId}/basket-review`

          const anonymous = await api.get(url, {
            headers: store,
            validateStatus: () => true,
          })
          const foreign = await api.get(url, {
            headers: stranger.headers,
            validateStatus: () => true,
          })

          expect(anonymous.status).toBe(401)
          expect(foreign.status).toBe(401)
          expect(foreign.data).not.toHaveProperty("issues")
        })
      })
    })
  },
})
