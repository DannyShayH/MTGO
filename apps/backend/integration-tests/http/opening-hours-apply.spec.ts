import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { FlagRouter } from "@medusajs/framework/utils"
import OpeningHoursFeatureFlag from "../../src/feature-flags/opening-hours"
import { saveOpeningHoursWorkflow } from "../../src/workflows/opening-hours"
import { applyOpeningHoursWorkflow } from "../../src/workflows/opening-hours/apply"
import { readParticipation } from "../../src/workflows/restaurant-finance/participation"
import { copenhagenParts } from "../../src/workflows/shared/copenhagen-time"
import { restaurantOrdersHarness } from "../helpers/restaurant-orders"

jest.setTimeout(240000)

/** Tuesday 11:00–14:00 and 17:00–22:00, the discovery's example. */
const TUESDAY_SPLIT = [
  { weekday: 2, opens_at: 660, closes_at: 840 },
  { weekday: 2, opens_at: 1020, closes_at: 1320 },
]
/** Tuesday 11:00–22:00: the lunch period extended past 14:00. */
const TUESDAY_ALL_DAY = [{ weekday: 2, opens_at: 660, closes_at: 1320 }]

/**
 * Tuesday 8 January 2030, winter time. Every `now` lies after the real clock,
 * so History written during setup is older than each boundary, and a change
 * by hand is moved to its scripted time with `stampLatestEntry`. The real
 * every-minute job also runs in this app, so each test gives a Restaurant
 * with hours a 2030 History entry before relying on its state, or keeps the
 * flag off: the job then finds nothing newer to apply.
 */
const tuesday = (time: string) => `2030-01-08T${time}:00+01:00`

/** Automatic opening and closing from opening hours (#275), run with an explicit `now`. */
medusaIntegrationTestRunner({
  dbName: "medusa_ci_opening_hours_apply_http",
  env: { JWT_SECRET: "ci-only-opening-hours-apply-secret", REDIS_URL: "" },
  testSuite: ({ api, getContainer, dbUtils }) => {
    const harness = restaurantOrdersHarness({ api, getContainer, dbUtils })
    const {
      restaurants,
      signInAsStaffOf,
      placePaidOrder,
      reviewedCartOf,
      complete,
      accept,
      startPreparation,
    } = harness
    type Seeded = ReturnType<typeof harness.seeded>
    let admin: Seeded["admin"]
    let store: Seeded["store"]
    let pizzeriaId: Seeded["pizzeriaId"]
    let burgerId: Seeded["burgerId"]
    beforeEach(() => {
      ;({ admin, store, pizzeriaId, burgerId } = harness.seeded())
      flag(true)
    })

    const flag = (on: boolean) =>
      getContainer()
        .resolve<FlagRouter>(ContainerRegistrationKeys.FEATURE_FLAG_ROUTER)
        .setFlag(OpeningHoursFeatureFlag.key, on)
    const run = (time: string) =>
      applyOpeningHoursWorkflow(getContainer()).run({
        input: { now: tuesday(time) },
      })
    const isOpen = async (id: string) =>
      (await restaurants().retrieveRestaurant(id)).is_open
    /** The Open/Closed state the storefront, Admin and the partner app each show. */
    const shownOpen = async (id: string, staff: Record<string, string>) => {
      const [browsed, adminRead, partnerRead] = await Promise.all([
        api.get("/store/restaurants", { headers: store }),
        api.get(`/admin/restaurants/${id}`, { headers: admin }),
        api.get(`/partner/restaurants/${id}`, { headers: staff }),
      ])
      return {
        storefront: browsed.data.restaurants.find(
          (restaurant: { id: string }) => restaurant.id === id,
        )?.is_open,
        admin: adminRead.data.restaurant.is_open,
        partner: partnerRead.data.restaurant.is_open,
      }
    }
    const history = async (id: string) =>
      (
        await api.get(`/admin/restaurants/${id}/history?limit=50`, {
          headers: admin,
        })
      ).data.history as {
        kind: string
        occurred_at: string
        actor_type: string
        actor_id: string
        actor_name: string
      }[]
    const scheduled = async (id: string) =>
      (await history(id))
        .filter(({ actor_type }) => actor_type === "opening_hours")
        .map(({ kind, occurred_at }) => [kind, new Date(occurred_at)])
    const setHours = async (
      id: string,
      staff_id: string,
      periods: typeof TUESDAY_SPLIT,
      time: string,
    ) =>
      saveOpeningHoursWorkflow(getContainer()).run({
        input: {
          restaurant_id: id,
          staff_id,
          revision: (await restaurants().retrieveRestaurant(id))
            .opening_hours_revision,
          periods,
          now: tuesday(time),
        },
      })
    /** Moves the newest History entry, just written by a person, to its scripted time. */
    const stampLatestEntry = async (id: string, time: string) => {
      const [latest] = await restaurants().listRestaurantHistoryEntries(
        { restaurant_id: id },
        { order: { id: "DESC" }, take: 1 },
      )
      await restaurants().updateRestaurantHistoryEntries({
        id: latest.id,
        occurred_at: new Date(tuesday(time)),
      })
    }
    const byHand = async (
      action: "open" | "close",
      id: string,
      headers: Record<string, string>,
      time: string,
    ) => {
      const response = await api.post(
        `/partner/restaurants/${id}/${action}`,
        {},
        { headers },
      )
      expect(response.status).toBe(200)
      await stampLatestEntry(id, time)
    }

    it("opens and closes by itself at each Tuesday boundary, recorded with Opening hours as the actor", async () => {
      const { staffId } = await signInAsStaffOf(pizzeriaId, "a@pizzeria.test")
      const participation = (
        await readParticipation(getContainer(), [pizzeriaId])
      ).get(pizzeriaId)
      // Saved at 10:00, the hours apply at once: last Tuesday's closing is the latest boundary.
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "10:00")
      expect(await isOpen(pizzeriaId)).toBe(false)
      const states: [string, boolean][] = []
      for (const time of ["10:59", "11:00", "11:00", "13:59", "14:00"]) {
        await run(time)
        states.push([time, await isOpen(pizzeriaId)])
      }
      for (const time of ["17:00", "21:59", "22:00", "22:00"]) {
        await run(time)
        states.push([time, await isOpen(pizzeriaId)])
      }
      expect(states).toEqual([
        ["10:59", false],
        ["11:00", true],
        ["11:00", true],
        ["13:59", true],
        ["14:00", false],
        ["17:00", true],
        ["21:59", true],
        ["22:00", false],
        ["22:00", false],
      ])
      const entries = await history(pizzeriaId)
      expect(entries.slice(0, 5)).toEqual(
        ["closed", "opened", "closed", "opened", "closed"].map((kind) =>
          expect.objectContaining({
            kind,
            actor_type: "opening_hours",
            actor_id: pizzeriaId,
            actor_name: "Opening hours",
          }),
        ),
      )
      expect(await scheduled(pizzeriaId)).toEqual([
        ["closed", new Date(tuesday("22:00"))],
        ["opened", new Date(tuesday("17:00"))],
        ["closed", new Date(tuesday("14:00"))],
        ["opened", new Date(tuesday("11:00"))],
        ["closed", new Date(tuesday("10:00"))],
      ])
      // The service fee's active days follow participation only.
      expect(
        (await readParticipation(getContainer(), [pizzeriaId])).get(pizzeriaId),
      ).toEqual(participation)
    })

    it("stays closed after closing by hand at 12:00 until the 17:00 opening", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "b@pizzeria.test",
      )
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "10:00")
      await run("11:00")
      await byHand("close", pizzeriaId, headers, "12:00")
      for (const time of ["12:01", "13:00", "14:00", "16:59"]) await run(time)
      expect(await isOpen(pizzeriaId)).toBe(false)
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
    })

    it("stays closed by hand when a save at 12:30 moves the opening to 12:15, until the 14:00 closing", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "j@pizzeria.test",
      )
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "10:00")
      await run("11:00")
      await byHand("close", pizzeriaId, headers, "12:00")
      const lateLunch = [
        { weekday: 2, opens_at: 735, closes_at: 840 },
        TUESDAY_SPLIT[1],
      ]
      await setHours(pizzeriaId, staffId, lateLunch, "12:30")
      expect(await isOpen(pizzeriaId)).toBe(false)
      // A second save still finds the change by hand in force.
      await setHours(pizzeriaId, staffId, lateLunch, "12:45")
      for (const time of ["12:46", "13:59", "14:00", "16:59"]) await run(time)
      expect(await isOpen(pizzeriaId)).toBe(false)
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
      expect(await scheduled(pizzeriaId)).toEqual([
        ["opened", new Date(tuesday("17:00"))],
        ["opened", new Date(tuesday("11:00"))],
        ["closed", new Date(tuesday("10:00"))],
      ])
    })

    it("stays open after opening by hand at 15:00 and closes at 22:00", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "c@pizzeria.test",
      )
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "14:30")
      expect(await isOpen(pizzeriaId)).toBe(false)
      await byHand("open", pizzeriaId, headers, "15:00")
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
      expect(await scheduled(pizzeriaId)).toEqual([
        ["closed", new Date(tuesday("14:30"))],
      ])
      await run("22:00")
      expect(await isOpen(pizzeriaId)).toBe(false)
    })

    it("never opens an inactive Restaurant, and a reactivation during a period stays Closed until the next opening", async () => {
      const { staffId } = await signInAsStaffOf(burgerId, "d@burger.test")
      await api.post(
        `/admin/restaurants/${burgerId}/deactivate`,
        { reason: "Paused for the test" },
        { headers: admin },
      )
      await stampLatestEntry(burgerId, "09:00")
      await setHours(burgerId, staffId, TUESDAY_SPLIT, "09:30")
      await run("11:00")
      expect(await isOpen(burgerId)).toBe(false)
      const activated = await api.post(
        `/admin/restaurants/${burgerId}/activate`,
        {},
        { headers: admin },
      )
      expect(activated.status).toBe(200)
      await stampLatestEntry(burgerId, "12:00")
      for (const time of ["12:01", "14:00", "16:59"]) await run(time)
      expect(await isOpen(burgerId)).toBe(false)
      await run("17:00")
      expect(await isOpen(burgerId)).toBe(true)
    })

    it("closes at once when staff move today's closing from 22:00 to 20:00 at 21:00", async () => {
      const { staffId } = await signInAsStaffOf(pizzeriaId, "e@pizzeria.test")
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "16:00")
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
      await setHours(
        pizzeriaId,
        staffId,
        [TUESDAY_SPLIT[0], { weekday: 2, opens_at: 1020, closes_at: 1200 }],
        "21:00",
      )
      expect(await isOpen(pizzeriaId)).toBe(false)
      expect((await scheduled(pizzeriaId))[0]).toEqual([
        "closed",
        new Date(tuesday("21:00")),
      ])
    })

    it("opens at once when staff extend the lunch closing at 15:00, after the hours closed it at 14:00 (#298)", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "k@pizzeria.test",
      )
      await setHours(pizzeriaId, staffId, [TUESDAY_SPLIT[0]], "10:00")
      await run("11:00")
      await run("14:00")
      expect(await isOpen(pizzeriaId)).toBe(false)
      await setHours(pizzeriaId, staffId, TUESDAY_ALL_DAY, "15:00")
      // Admin, the partner app and the storefront all show the stored state.
      expect(await shownOpen(pizzeriaId, headers)).toEqual({
        storefront: true,
        admin: true,
        partner: true,
      })
      await run("15:01")
      expect(await isOpen(pizzeriaId)).toBe(true)
      await run("22:00")
      expect(await isOpen(pizzeriaId)).toBe(false)
    })

    it("keeps a Restaurant closed by hand without hours Closed when its first hours are saved during an opening, until the next opening (#298, decision 3)", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "l@pizzeria.test",
      )
      // Seeded Open and without hours, staff close by hand during lunch.
      await byHand("close", pizzeriaId, headers, "11:30")
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "12:00")
      expect(await isOpen(pizzeriaId)).toBe(false)
      await run("12:01")
      expect(await isOpen(pizzeriaId)).toBe(false)
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
    })

    it("keeps a Restaurant reactivated during an opening Closed when its first hours are saved, until the next opening (#298, story 25)", async () => {
      const { staffId } = await signInAsStaffOf(burgerId, "m@burger.test")
      await api.post(
        `/admin/restaurants/${burgerId}/deactivate`,
        { reason: "Paused for the test" },
        { headers: admin },
      )
      await stampLatestEntry(burgerId, "09:00")
      await api.post(
        `/admin/restaurants/${burgerId}/activate`,
        {},
        { headers: admin },
      )
      await stampLatestEntry(burgerId, "11:30")
      await setHours(burgerId, staffId, TUESDAY_SPLIT, "12:00")
      expect(await isOpen(burgerId)).toBe(false)
      await run("16:59")
      expect(await isOpen(burgerId)).toBe(false)
      await run("17:00")
      expect(await isOpen(burgerId)).toBe(true)
    })

    it("opens on the first run after downtime over an opening, and a second run changes nothing", async () => {
      const { staffId } = await signInAsStaffOf(pizzeriaId, "f@pizzeria.test")
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "10:55")
      expect(await isOpen(pizzeriaId)).toBe(false)
      await run("11:10")
      await run("11:10")
      expect(await isOpen(pizzeriaId)).toBe(true)
      expect(await scheduled(pizzeriaId)).toEqual([
        ["opened", new Date(tuesday("11:10"))],
        ["closed", new Date(tuesday("10:55"))],
      ])
    })

    it("lets an accepted Order continue through a scheduled closing and refuses a new one as closed", async () => {
      const { staffId, headers } = await signInAsStaffOf(
        pizzeriaId,
        "g@pizzeria.test",
      )
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "16:00")
      await run("17:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
      const order = await placePaidOrder(pizzeriaId)
      expect((await accept(headers, order.id)).status).toBe(200)
      const { cartId } = await reviewedCartOf(pizzeriaId)

      await run("22:00")

      expect(await isOpen(pizzeriaId)).toBe(false)
      expect((await startPreparation(headers, order.id)).status).toBe(200)
      const refused = await complete(cartId).catch(
        (error: { response: { status: number; data: unknown } }) =>
          error.response,
      )
      expect(refused.status).toBe(400)
      expect(refused.data).toMatchObject({
        issues: [
          {
            code: "restaurant_not_receiving_orders",
            reason: "restaurant_closed",
          },
        ],
      })
    })

    it("never changes a Restaurant without hours, and changes nothing while the flag is off", async () => {
      const { staffId } = await signInAsStaffOf(pizzeriaId, "h@pizzeria.test")
      flag(false)
      // At 15:00, between the periods, a save would close it if the hours applied.
      await setHours(pizzeriaId, staffId, TUESDAY_SPLIT, "15:00")
      expect(await isOpen(pizzeriaId)).toBe(true)
      for (const time of ["14:00", "17:00", "22:00"]) await run(time)
      expect(await isOpen(pizzeriaId)).toBe(true)
      expect(await isOpen(burgerId)).toBe(true)
      expect(await scheduled(pizzeriaId)).toEqual([])
      flag(true)
      await run("23:00")
      expect(await isOpen(burgerId)).toBe(true)
      expect(await scheduled(burgerId)).toEqual([])
      // Turned on again, the missed closing applies on the first run.
      expect(await isOpen(pizzeriaId)).toBe(false)
    })

    it("applies a save at once and shows the next change on the partner Restaurant read", async () => {
      const { headers } = await signInAsStaffOf(pizzeriaId, "i@pizzeria.test")
      const url = `/partner/restaurants/${pizzeriaId}`
      flag(false)
      expect(
        (await api.get(url, { headers })).data.restaurant,
      ).not.toHaveProperty("next_change")
      flag(true)
      expect(
        (await api.get(url, { headers })).data.restaurant,
      ).not.toHaveProperty("next_change")
      // One hour every day, starting an hour or so from now, so it is closed now.
      const local = copenhagenParts(new Date())
      const opens_at =
        (Math.floor((local.hour * 60 + local.minute) / 15) * 15 + 60) % 1440
      const periods = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        opens_at,
        closes_at: (opens_at + 60) % 1440,
      }))
      const saved = await api.put(
        `${url}/opening-hours`,
        { revision: 0, periods },
        { headers },
      )
      expect(saved.status).toBe(200)
      const restaurant = (await api.get(url, { headers })).data.restaurant
      expect(restaurant.is_open).toBe(false)
      expect(restaurant.next_change.kind).toBe("open")
      const untilOpening =
        new Date(restaurant.next_change.at).getTime() - Date.now()
      expect(untilOpening).toBeGreaterThan(0)
      expect(untilOpening).toBeLessThanOrEqual(2 * 60 * 60 * 1000)
      expect((await history(pizzeriaId))[0]).toMatchObject({
        kind: "closed",
        actor_type: "opening_hours",
      })
    })
  },
})
