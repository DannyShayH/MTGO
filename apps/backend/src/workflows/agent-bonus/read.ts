import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { requireAuthorizedDeliveryAgent } from "../delivery/agent-access"
import { copenhagenMonthOf } from "../shared/copenhagen-time"
import { calculateBonusAmount, sumPoints } from "./calculation"
import { readBonusMonthFacts, readPreviousBonusMonth } from "./month-facts"

const readAgentBonusStep = createStep(
  "read-agent-bonus",
  async (input: { agent_id: string }, { container }) => {
    await requireAuthorizedDeliveryAgent(container, input.agent_id)
    const now = new Date()
    const month = copenhagenMonthOf(now)
    // Every agent's delivered work this month: the estimate shares the pool
    // by all points so far, but only the caller's own figures leave here.
    const {
      deliveries: scoredDeliveries,
      funding: { pool },
    } = await readBonusMonthFacts(container, month, {
      // Once last month is finalized, its Carried loss and the facts
      // recorded since its cut-off count here. Until its 8th they still
      // count there.
      previous: await readPreviousBonusMonth(container, month),
    })
    const sumDeliveryPoints = (rows: typeof scoredDeliveries) =>
      sumPoints(rows.flatMap(({ calculation }) => calculation?.points ?? []))
    const allPoints = sumDeliveryPoints(scoredDeliveries)
    const agentDeliveries = scoredDeliveries.filter(
      ({ delivery }) => delivery.assigned_agent_id === input.agent_id,
    )
    const agentDeliveriesWithPoints = agentDeliveries.filter(
      ({ calculation }) => calculation,
    )
    const estimate = calculateBonusAmount(
      pool,
      allPoints,
      sumDeliveryPoints(agentDeliveriesWithPoints),
    )
    const rows = agentDeliveries.map(({ delivery, calculation }) => ({
      id: delivery.id,
      order_reference: delivery.order_reference,
      handover_at: delivery.terminal_at,
      picked_up_at: delivery.picked_up_at,
      calculation,
      // Approximate: this delivery's points at the current DKK per point.
      amount: calculation
        ? calculateBonusAmount(pool, allPoints, calculation.points)
        : null,
    }))
    return new StepResponse({
      month,
      calculated_at: now.toISOString(),
      status: "provisional" as const,
      pool: pool === null ? ("none" as const) : ("funded" as const),
      // Calculated when read and never stored.
      estimate:
        estimate === null
          ? null
          : {
              amount: estimate,
              delivery_count: agentDeliveriesWithPoints.length,
            },
      deliveries: rows,
    })
  },
)

export const readAgentBonusWorkflow = createWorkflow(
  "read-agent-bonus",
  function (input: { agent_id: string }) {
    return new WorkflowResponse(readAgentBonusStep(input))
  },
)
