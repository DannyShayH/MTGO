/**
 * Times Order submission (#317; ADR-0014: every submission within five
 * seconds with the mock payment provider answering at once) under twenty
 * simultaneous Customers, against a running backend (MEDUSA_BACKEND_URL,
 * default http://localhost:9000). Run from apps/backend:
 *
 *   npx medusa exec ./src/scripts/check-order-submission-performance.ts
 *
 * It places real Orders, so it refuses any database that is not local,
 * disposable CI or staging, and uses only a demo Restaurant: the synthetic
 * "Pizzeria Nørrebro" of `seed-demo-restaurant`, or the Restaurant named by
 * ORDER_SUBMISSION_RESTAURANT_ID. That Restaurant must be active, open and
 * have a dish and a delivery-area postal code; `seed-demo-restaurant` alone
 * leaves it inactive, so on staging name an active demo-world Restaurant.
 *
 * Twenty synthetic Customers (`order-submission-check-NN@example.test`,
 * created on the first run) get a fresh random password each run, which is
 * never printed, and sign in over HTTP like a storefront. Each prepares a
 * reviewed cart of one dish with the mock payment in-process, through the
 * real cart workflows; then all twenty `POST /store/carts/:id/complete`
 * requests start at once, and only those are timed. There is no warm-up
 * submission, because it would place an Order of its own.
 *
 * Afterwards it counts the Customers' new Orders, so a duplicate placement
 * shows, and cancels every Order of theirs that is still open, as its
 * Customer with the mock refund, so the demo Restaurant's queue is left as
 * it was; an earlier run's leftovers are cancelled too. It prints one JSON
 * report on stdout and fails when the target is missed or an Order stays
 * open. Run it on its own: two runs at once would count each other's
 * Orders. ORDER_SUBMISSION_RESTAURANT_ID is not checked for being demo data;
 * the database guard keeps the run on local, CI or synthetic staging data.
 */
import { randomBytes } from "node:crypto"
import type { ExecArgs, MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { createCustomersWorkflow } from "@medusajs/medusa/core-flows"
import { prepareDemoPaidCart } from "../lib/demo-paid-order"
import { ensureVerifiedCustomerLogin } from "../lib/demo-world/login"
import {
  judgeSubmissions,
  SUBMISSION_TARGET_MS,
  type Submission,
} from "../lib/order-submission"
import { measurementEnvironment } from "../lib/read-timing"
import { syntheticSeedAllowed } from "../lib/synthetic-seed-allowed"
import { RESTAURANT_MODULE } from "../modules/restaurant"
import type RestaurantModuleService from "../modules/restaurant/service"
import { ensureMenuCommerceSetupWorkflow } from "../workflows/menu"
import { readRestaurantWithMenu } from "../workflows/menu/steps/read-menu"
import { cancelCustomerOrderWorkflow } from "../workflows/order-operations"

const CUSTOMER_COUNT = 20
const CHECK_KEY = "order_submission_check_317"
/** The address rules accept letters only, so every check Customer shares it. */
const CHECK_NAME = { first_name: "Kunde", last_name: "Tjek" }

/** The demo Restaurant the Orders are placed with, and the dish ordered. */
async function demoRestaurant(container: MedusaContainer) {
  const wanted = process.env.ORDER_SUBMISSION_RESTAURANT_ID
  const [seeded] = wanted
    ? [{ id: wanted }]
    : await container
        .resolve<RestaurantModuleService>(RESTAURANT_MODULE)
        .listRestaurants(
          {
            name: "Pizzeria Nørrebro",
            contact_email: "kontakt@pizzeria.example",
          },
          { select: ["id"], take: 1 },
        )
  const found = seeded && (await readRestaurantWithMenu(container, seeded.id))
  if (!found)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      wanted
        ? `No Restaurant ${wanted}`
        : "No demo Pizzeria Nørrebro; set ORDER_SUBMISSION_RESTAURANT_ID to an active, open Restaurant",
    )
  const dish = found.menu
    .flatMap(({ dishes }) => dishes)
    .find(({ is_sold_out }) => !is_sold_out)
  const postalCode = found.restaurant.delivery_area_postal_codes?.[0]
  if (!found.restaurant.is_active || !found.restaurant.is_open || !dish)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `${found.restaurant.name} must be active and open, with a dish`,
    )
  if (!postalCode)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `${found.restaurant.name} has no delivery-area postal code`,
    )
  return {
    id: seeded.id,
    name: found.restaurant.name,
    dish,
    postal_code: postalCode.postal_code,
  }
}

/** The twenty synthetic Customers, created on the first run. */
async function checkCustomers(container: MedusaContainer) {
  const emails = Array.from(
    { length: CUSTOMER_COUNT },
    (_, index) =>
      `order-submission-check-${String(index + 1).padStart(2, "0")}@example.test`,
  )
  const service = container.resolve(Modules.CUSTOMER)
  const existing = await service.listCustomers(
    { email: emails, has_account: true },
    { select: ["id", "email"], take: null },
  )
  const missing = emails.filter(
    (email) => !existing.some((customer) => customer.email === email),
  )
  if (missing.length)
    await createCustomersWorkflow(container).run({
      input: {
        customersData: missing.map((email) => ({
          email,
          ...CHECK_NAME,
          has_account: true,
          metadata: { [CHECK_KEY]: true },
        })),
      },
    })
  const customers = await service.listCustomers(
    { email: emails, has_account: true },
    { select: ["id", "email", "first_name", "last_name", "phone"], take: null },
  )
  return emails.map((email) =>
    customers.find((customer) => customer.email === email)!,
  )
}

/**
 * The publishable key a storefront sends: one of the menu sales channel,
 * else the initial seed's default key, which the storefront builds use.
 */
async function publishableKey(
  container: MedusaContainer,
  sales_channel_id: string,
) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "api_key",
      fields: ["token", "title", "sales_channels.id"],
      filters: { type: "publishable", revoked_at: null },
    })
  const keys = data as {
    token: string
    title: string
    sales_channels?: { id: string }[]
  }[]
  const key =
    keys.find(({ sales_channels }) =>
      sales_channels?.some(({ id }) => id === sales_channel_id),
    ) ?? keys.find(({ title }) => title === "Default Publishable API Key")
  if (!key)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No storefront publishable key",
    )
  return key.token
}

/** Every Order the Customers hold. */
async function ordersOf(container: MedusaContainer, customerIds: string[]) {
  const orders = await container
    .resolve(Modules.ORDER)
    .listOrders(
      { customer_id: customerIds },
      { select: ["id", "customer_id", "status"], take: null },
    )
  return orders as { id: string; customer_id: string; status: string }[]
}

/**
 * The Customers sign in over HTTP, like a storefront, with a fresh random
 * password that lives only here. Returns their bearer tokens, in order.
 */
async function signIn(
  container: MedusaContainer,
  base: string,
  customers: { id: string; email: string }[],
) {
  const password = randomBytes(24).toString("base64url")
  const tokens: string[] = []
  for (const customer of customers) {
    await ensureVerifiedCustomerLogin(container, customer, password)
    const response = await fetch(`${base}/auth/customer/customer-emailpass`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: customer.email, password }),
    })
    const { token } = (await response.json()) as { token?: string }
    if (!response.ok || !token)
      throw new MedusaError(
        MedusaError.Types.UNAUTHORIZED,
        `Sign-in failed with ${response.status}`,
      )
    tokens.push(token)
  }
  return tokens
}

/**
 * Cancels, as its Customer and with the mock refund, every Order of the
 * check Customers that is not cancelled yet: this run's, and any an earlier
 * run left behind. Only these synthetic Customers' Orders are touched.
 */
async function cancelOpenOrders(
  container: MedusaContainer,
  customerIds: string[],
) {
  const open = (await ordersOf(container, customerIds)).filter(
    ({ status }) => status !== "canceled",
  )
  let cancelled = 0
  const notCancelled: { order_id: string; reason: string }[] = []
  for (const order of open) {
    try {
      await cancelCustomerOrderWorkflow(container).run({
        input: { customer_id: order.customer_id, order_id: order.id },
      })
      cancelled++
    } catch (error) {
      notCancelled.push({ order_id: order.id, reason: messageOf(error) })
    }
  }
  return { cancelled, not_cancelled: notCancelled }
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

export default async function checkOrderSubmissionPerformance({
  container,
}: ExecArgs) {
  const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  if (
    !syntheticSeedAllowed(
      config.projectConfig.databaseUrl || "",
      process.env.NODE_ENV,
    )
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "synthetic_seed_database_required",
    )
  const base = process.env.MEDUSA_BACKEND_URL ?? "http://localhost:9000"
  const restaurant = await demoRestaurant(container)
  const [region] = await container
    .resolve(Modules.REGION)
    .listRegions({ currency_code: "dkk" })
  if (!region)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "No DKK region; run the backend migrations first",
    )
  const {
    result: { sales_channel_id },
  } = await ensureMenuCommerceSetupWorkflow(container).run({ input: undefined })
  const key = await publishableKey(container, sales_channel_id)
  const customers = await checkCustomers(container)
  const customerIds = customers.map(({ id }) => id)

  const tokens = await signIn(container, base, customers)

  const runStartedAt = new Date().toISOString()
  const carts: string[] = []
  for (const customer of customers)
    carts.push(
      await prepareDemoPaidCart(container, {
        region_id: region.id,
        customer: { ...customer, ...CHECK_NAME },
        dish: restaurant.dish,
        postal_code: restaurant.postal_code,
        metadata: { [CHECK_KEY]: runStartedAt },
      }),
    )

  const before = new Set(
    (await ordersOf(container, customerIds)).map(({ id }) => id),
  )
  /** Each refusal's status and message, so a failed run says why. */
  const refusals = new Map<string, number>()
  const countRefusal = (reason: string) =>
    refusals.set(reason, (refusals.get(reason) ?? 0) + 1)
  const submit = async (cartId: string, index: number): Promise<Submission> => {
    const started = performance.now()
    try {
      const response = await fetch(`${base}/store/carts/${cartId}/complete`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-publishable-api-key": key,
          authorization: `Bearer ${tokens[index]}`,
        },
        body: "{}",
      })
      const ms = performance.now() - started
      const body = (await response.json().catch(() => ({}))) as {
        message?: string
        order?: { id: string; payment_collections?: { payments?: unknown[] }[] }
      }
      if (response.status !== 200)
        countRefusal(`${response.status} ${body.message ?? "no message"}`)
      return {
        status: response.status,
        ms,
        order_id: body.order?.id ?? null,
        payments: body.order?.payment_collections?.[0]?.payments?.length ?? 0,
      }
    } catch (error) {
      countRefusal(`no response: ${messageOf(error)}`)
      return {
        status: 0,
        ms: performance.now() - started,
        order_id: null,
        payments: 0,
      }
    }
  }
  const submissions = await Promise.all(
    carts.map((cartId, index) => submit(cartId, index)),
  )

  const placed = (await ordersOf(container, customerIds)).filter(
    ({ id }) => !before.has(id),
  )
  const verdict = judgeSubmissions(submissions, {
    ordersPlaced: placed.length,
  })

  // Leave the demo Restaurant's queue as it was: each Customer cancels.
  const cleanup = await cancelOpenOrders(container, customerIds)

  const report = {
    restaurant: { id: restaurant.id, name: restaurant.name },
    timing: {
      workload: `${CUSTOMER_COUNT} Customers submit a reviewed one-dish cart paid with the mock provider at the same moment (POST /store/carts/:id/complete), no warm-up`,
      target: `every submission within ${SUBMISSION_TARGET_MS} ms, each exactly one paid Order`,
      ...verdict,
      refusals: Object.fromEntries(refusals),
      durations_ms: submissions.map(({ ms }) => Math.round(ms)),
    },
    cleanup,
    environment: {
      measured_at: new Date().toISOString(),
      ...measurementEnvironment(base),
    },
  }
  // A report for the person running it, not an application log record
  // (coding standard 7.3), so it goes to stdout as it is.
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (cleanup.not_cancelled.length)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "order_submission_cleanup_incomplete",
    )
  if (!verdict.met)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "order_submission_target_missed",
    )
}
