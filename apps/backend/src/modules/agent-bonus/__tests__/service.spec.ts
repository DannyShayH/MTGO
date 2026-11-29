import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { AGENT_BONUS_MODULE } from ".."
import AgentBonusModuleService, { type MonthFinalization } from "../service"
import BonusMonth from "../models/bonus-month"
import BonusAward from "../models/bonus-award"

jest.setTimeout(60 * 1000)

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
    { agent_id: "agent_a", points: "1000", delivery_count: 9, amount: "99.9" },
    { agent_id: "agent_b", points: "0.001", delivery_count: 1, amount: "0" },
  ],
  ...overrides,
})

moduleIntegrationTestRunner<AgentBonusModuleService>({
  moduleName: AGENT_BONUS_MODULE,
  moduleModels: [BonusMonth, BonusAward],
  resolve: "./src/modules/agent-bonus",
  testSuite: ({ service }) => {
    it("stores one finalized month with one award per agent, DKK 0.00 included", async () => {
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
          delivery_count: 9,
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
    })

    it("has no create, update, delete or restore path outside finalization", async () => {
      const { month } = await service.finalizeMonth(finalization())
      const [award] = await service.listBonusAwards({ agent_id: "agent_a" })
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
      expect(
        (await service.listBonusAwards({ agent_id: "agent_a" }))[0].raw_amount
          .value,
      ).toBe("99.9")
      expect(await service.listBonusAwards({})).toHaveLength(2)
    })

    it("stores nothing and fails when a month cannot be stored", async () => {
      await expect(
        service.finalizeMonth(
          finalization({
            awards: [
              {
                agent_id: "agent_a",
                points: "1",
                delivery_count: 1,
                amount: "-1",
              },
            ],
          }),
        ),
      ).rejects.toThrow(/bonus_award_amount_non_negative/)
      expect(await service.listBonusMonths({})).toEqual([])
    })
  },
})
