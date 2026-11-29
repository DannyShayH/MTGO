import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { AGENT_BONUS_MODULE } from ".."
import AgentBonusModuleService, {
  type FinalizedDelivery,
  type MonthFinalization,
} from "../service"
import BonusMonth from "../models/bonus-month"
import BonusAward from "../models/bonus-award"
import BonusDelivery from "../models/bonus-delivery"

jest.setTimeout(60 * 1000)

/** A delivered Order an award counts, as finalization scores it. */
const counted = (delivery_id: string, points: string): FinalizedDelivery => ({
  delivery_id,
  order_reference: 1001,
  handover_at: new Date("2026-10-15T18:30:00Z"),
  picked_up_at: new Date("2026-10-15T18:00:00Z"),
  food_value: points,
  time_bonus: false,
  rating_bonus: false,
  points,
})

const finalization = (
  overrides: Partial<MonthFinalization> = {},
): MonthFinalization => ({
  month: "2026-10",
  cut_off_at: new Date("2026-11-07T23:00:00Z"),
  commission: "1000",
  reversals: "0",
  compensation: "300",
  carried_loss_in: "200",
  balance: "500",
  pool: "100",
  all_points: "1001",
  dkk_per_point: "0.0999000999000999001",
  total_awarded: "99.9",
  retained_remainder: "0.1",
  carried_loss_out: "0",
  evidence_warning: { problems: [{ code: "recognition_pending", count: 1 }] },
  awards: [
    {
      agent_id: "agent_a",
      points: "1000",
      amount: "99.9",
      deliveries: [counted("idel_1", "600"), counted("idel_2", "400")],
    },
    {
      agent_id: "agent_b",
      points: "0.001",
      amount: "0",
      deliveries: [counted("idel_3", "0.001")],
    },
  ],
  ...overrides,
})

moduleIntegrationTestRunner<AgentBonusModuleService>({
  moduleName: AGENT_BONUS_MODULE,
  moduleModels: [BonusMonth, BonusAward, BonusDelivery],
  resolve: "./src/modules/agent-bonus",
  testSuite: ({ service }) => {
    it("stores one finalized month with one award per agent, DKK 0.00 included, and the deliveries each counts", async () => {
      const first = await service.finalizeMonth(finalization())
      expect(first.outcome).toBe("finalized")
      expect(first.month).toMatchObject({
        month: "2026-10",
        status: "finalized",
        finalized_at: expect.any(Date),
        evidence_warning: {
          problems: [{ code: "recognition_pending", count: 1 }],
        },
      })
      expect(first.month.raw_carried_loss_in.value).toBe("200")
      expect(first.month.raw_carried_loss_out.value).toBe("0")
      const awards = await service.listBonusAwards(
        { month: "2026-10" },
        { order: { agent_id: "ASC" } },
      )
      expect(
        awards.map(({ agent_id, delivery_count, raw_amount, raw_points }) => ({
          agent_id,
          delivery_count,
          amount: raw_amount.value,
          points: raw_points.value,
        })),
      ).toEqual([
        {
          agent_id: "agent_a",
          delivery_count: 2,
          amount: "99.9",
          points: "1000",
        },
        {
          agent_id: "agent_b",
          delivery_count: 1,
          amount: "0",
          points: "0.001",
        },
      ])
      // Exact decimals survive storage.
      const [stored] = await service.listBonusMonths({ month: "2026-10" })
      expect(stored.raw_dkk_per_point?.value).toBe("0.0999000999000999001")
      // Each award's count is the deliveries it stores.
      const deliveries = await service.listBonusDeliveries(
        { month: "2026-10" },
        { order: { delivery_id: "ASC" } },
      )
      expect(
        deliveries.map(({ agent_id, delivery_id, raw_points }) => ({
          agent_id,
          delivery_id,
          points: raw_points.value,
        })),
      ).toEqual([
        { agent_id: "agent_a", delivery_id: "idel_1", points: "600" },
        { agent_id: "agent_a", delivery_id: "idel_2", points: "400" },
        { agent_id: "agent_b", delivery_id: "idel_3", points: "0.001" },
      ])
    })

    it("keeps one month and its awards when concurrent runs race, and returns it on a repeat", async () => {
      // Without the workflow's lock, the unique month refuses the losing
      // insert, which then returns the month the winner stored.
      const results = await Promise.all([
        service.finalizeMonth(finalization()),
        service.finalizeMonth(finalization()),
      ])
      const stored = results.map((result) => result.month.id)
      expect(new Set(stored).size).toBe(1)
      expect(results.map(({ outcome }) => outcome).sort()).toEqual([
        "already_finalized",
        "finalized",
      ])
      const repeat = await service.finalizeMonth(finalization({ pool: "999" }))
      expect(repeat).toMatchObject({
        outcome: "already_finalized",
        month: { id: stored[0] },
      })
      expect(repeat.month.raw_pool?.value).toBe("100")
      expect(await service.listBonusMonths({})).toHaveLength(1)
      expect(await service.listBonusAwards({})).toHaveLength(2)
      expect(await service.listBonusDeliveries({})).toHaveLength(3)
    })

    it("has no create, update, delete or restore path outside finalization", async () => {
      const { month } = await service.finalizeMonth(finalization())
      const [award] = await service.listBonusAwards({ agent_id: "agent_a" })
      const [delivery] = await service.listBonusDeliveries({
        agent_id: "agent_a",
      })
      const refused = {
        type: "not_allowed",
        code: "bonus_month_finalized",
      }
      await expect(
        service.updateBonusMonths({ id: month.id, pool: 1 }),
      ).rejects.toMatchObject(refused)
      await expect(service.deleteBonusMonths(month.id)).rejects.toMatchObject(
        refused,
      )
      await expect(
        service.softDeleteBonusMonths(month.id),
      ).rejects.toMatchObject(refused)
      await expect(service.restoreBonusMonths(month.id)).rejects.toMatchObject(
        refused,
      )
      await expect(
        service.createBonusMonths(finalization({ month: "2026-11" }) as never),
      ).rejects.toMatchObject(refused)
      await expect(
        service.updateBonusAwards({ id: award.id, amount: 1000 }),
      ).rejects.toMatchObject(refused)
      await expect(service.deleteBonusAwards(award.id)).rejects.toMatchObject(
        refused,
      )
      await expect(
        service.softDeleteBonusAwards(award.id),
      ).rejects.toMatchObject(refused)
      await expect(service.restoreBonusAwards(award.id)).rejects.toMatchObject(
        refused,
      )
      await expect(
        service.createBonusAwards({
          month: "2026-10",
          agent_id: "agent_c",
          points: 1,
          delivery_count: 1,
          amount: 1,
        }),
      ).rejects.toMatchObject(refused)
      await expect(
        service.updateBonusDeliveries({ id: delivery.id, points: 1000 }),
      ).rejects.toMatchObject(refused)
      await expect(
        service.deleteBonusDeliveries(delivery.id),
      ).rejects.toMatchObject(refused)
      await expect(
        service.softDeleteBonusDeliveries(delivery.id),
      ).rejects.toMatchObject(refused)
      await expect(
        service.restoreBonusDeliveries(delivery.id),
      ).rejects.toMatchObject(refused)
      await expect(
        service.createBonusDeliveries({
          ...counted("idel_4", "1"),
          month: "2026-10",
          agent_id: "agent_c",
          food_value: 1,
          points: 1,
        }),
      ).rejects.toMatchObject(refused)
      expect(
        (await service.listBonusAwards({ agent_id: "agent_a" }))[0].raw_amount
          .value,
      ).toBe("99.9")
      expect(await service.listBonusAwards({})).toHaveLength(2)
      expect(await service.listBonusDeliveries({})).toHaveLength(3)
    })

    it("stores nothing and fails when a month cannot be stored", async () => {
      await expect(
        service.finalizeMonth(
          finalization({
            awards: [
              {
                agent_id: "agent_a",
                points: "1",
                amount: "-1",
                deliveries: [counted("idel_1", "1")],
              },
            ],
          }),
        ),
      ).rejects.toThrow(/bonus_award_amount_non_negative/)
      expect(await service.listBonusMonths({})).toEqual([])
      expect(await service.listBonusDeliveries({})).toEqual([])
    })
  },
})
