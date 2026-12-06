import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { RESTAURANT_FINANCE_MODULE } from ".."
import RestaurantFinanceModuleService from "../service"
import FinanceReceipt, {
  type FinanceSourceKind,
} from "../models/finance-receipt"
import FinanceJournalEntry from "../models/finance-journal-entry"
import FinanceClosure from "../models/finance-closure"
import FinanceServiceFee from "../models/finance-service-fee"
import FinanceProblem from "../models/finance-problem"

jest.setTimeout(60 * 1000)

const CUTOFF = new Date("2026-11-30T23:00:00Z")
const minutes = (offset: number) =>
  new Date(CUTOFF.getTime() + offset * 60 * 1000)
const BEFORE = minutes(-1)
const AFTER = minutes(1)

const receipt = (
  source_id: string,
  posted_at: Date,
  source_kind: FinanceSourceKind = "order_delivered",
) => ({
  source_kind,
  source_id,
  restaurant_id: "rest_1",
  order_id: source_id,
  outcome: "delivered",
  occurred_at: posted_at,
  original_month: "2026-11",
  posted_at,
  posting_month: "2026-11",
  terms_version: "v1",
  currency_code: "dkk",
  evidence: {},
  payload_digest: `digest-${source_id}`,
})

const problem = (source_id: string, detected_at: Date) => ({
  source_kind: "order_delivered" as const,
  source_id,
  restaurant_id: "rest_1",
  order_id: source_id,
  code: "missing_financial_basis" as const,
  original_month: "2026-11",
  detected_at,
})

/**
 * Which delivered handovers finance has not accounted for (#328): the
 * statement and Earnings ask this about every handover ever, so it is
 * answered in the database and returns only the unaccounted ids.
 */
moduleIntegrationTestRunner<RestaurantFinanceModuleService>({
  moduleName: RESTAURANT_FINANCE_MODULE,
  moduleModels: [
    FinanceReceipt,
    FinanceJournalEntry,
    FinanceClosure,
    FinanceServiceFee,
    FinanceProblem,
  ],
  resolve: "./src/modules/restaurant-finance",
  testSuite: ({ service }) => {
    beforeEach(async () => {
      await service.createFinanceReceipts([
        receipt("order_received_before", BEFORE),
        receipt("order_received_at", CUTOFF),
        receipt("order_received_after", AFTER),
        receipt("order_other_kind", BEFORE, "order_cancelled"),
        receipt("order_deleted", BEFORE),
      ])
      await service.createFinanceProblems([
        problem("order_problem_before", BEFORE),
        problem("order_problem_at", CUTOFF),
        problem("order_problem_after", AFTER),
      ])
      const [deleted] = await service.listFinanceReceipts({
        source_id: "order_deleted",
      })
      await service.softDeleteFinanceReceipts([deleted.id])
    })

    it.each([
      {
        source: "order_unknown",
        withoutCutoff: true,
        withCutoff: true,
        reason: "EP: neither a receipt nor a problem",
      },
      {
        source: "order_received_before",
        withoutCutoff: false,
        withCutoff: false,
        reason: "BVA: receipt posted one minute before the cutoff",
      },
      {
        source: "order_received_at",
        withoutCutoff: false,
        withCutoff: true,
        reason: "BVA: receipt posted at the cutoff, which is exclusive",
      },
      {
        source: "order_received_after",
        withoutCutoff: false,
        withCutoff: true,
        reason: "BVA: receipt posted one minute after the cutoff",
      },
      {
        source: "order_problem_before",
        withoutCutoff: false,
        withCutoff: false,
        reason: "BVA: problem detected one minute before the cutoff",
      },
      {
        source: "order_problem_at",
        withoutCutoff: false,
        withCutoff: true,
        reason: "BVA: problem detected at the cutoff, which is exclusive",
      },
      {
        source: "order_problem_after",
        withoutCutoff: false,
        withCutoff: true,
        reason: "BVA: problem detected one minute after the cutoff",
      },
      {
        source: "order_other_kind",
        withoutCutoff: true,
        withCutoff: true,
        reason: "EP: a receipt of another source kind accounts for nothing",
      },
      {
        source: "order_deleted",
        withoutCutoff: true,
        withCutoff: true,
        reason: "EP: a deleted receipt accounts for nothing",
      },
    ])(
      "$source is unaccounted: $withoutCutoff, before the cutoff: $withCutoff ($reason)",
      async ({ source, withoutCutoff, withCutoff }) => {
        const unaccounted = async (cutoff?: Date) =>
          (
            await service.listUnaccountedSources(
              "order_delivered",
              [source],
              cutoff,
            )
          ).includes(source)
        expect(await unaccounted()).toBe(withoutCutoff)
        expect(await unaccounted(CUTOFF)).toBe(withCutoff)
      },
    )

    it("names each unaccounted source once, in the order asked", async () => {
      await expect(
        service.listUnaccountedSources("order_delivered", [
          "order_deleted",
          "order_unknown",
          "order_received_before",
          "order_other_kind",
          "order_unknown",
        ]),
      ).resolves.toEqual(["order_deleted", "order_unknown", "order_other_kind"])
    })

    it("answers nothing for no sources", async () => {
      await expect(
        service.listUnaccountedSources("order_delivered", []),
      ).resolves.toEqual([])
    })
  },
})
