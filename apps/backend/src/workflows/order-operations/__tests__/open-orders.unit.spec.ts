import { openOrderStage } from "../open-orders"

const at = "2026-12-03T11:00:00.000Z"

/**
 * Decision table (coding standard §8.2) for where an accepted Open Order is,
 * the rule #259 counts by in the database (#293).
 *
 * | Rule | Picked up? | Kitchen state       | Assigned? | Stage                  |
 * | ---- | ---------- | ------------------- | --------- | ---------------------- |
 * | S1   | Yes        | -                   | -         | picked_up              |
 * | S2   | No         | accepted, preparing | -         | accepted_or_preparing  |
 * | S3   | No         | ready               | No        | ready_unassigned       |
 * | S4   | No         | ready               | Yes       | assigned_not_picked_up |
 */
describe("The stage of an accepted Open Order (#293)", () => {
  it.each([
    {
      record: {
        state: "ready",
        delivery_assigned_at: at,
        delivery_picked_up_at: at,
      },
      stage: "picked_up",
      reason: "DT S1: pickup decides before the kitchen state",
    },
    {
      record: {
        state: "accepted",
        delivery_assigned_at: null,
        delivery_picked_up_at: null,
      },
      stage: "accepted_or_preparing",
      reason: "DT S2: accepted, nothing started",
    },
    {
      record: {
        state: "preparing",
        delivery_assigned_at: at,
        delivery_picked_up_at: null,
      },
      stage: "accepted_or_preparing",
      reason:
        "DT S2: an agent assigned while the kitchen works counts with the kitchen",
    },
    {
      record: {
        state: "ready",
        delivery_assigned_at: null,
        delivery_picked_up_at: null,
      },
      stage: "ready_unassigned",
      reason: "DT S3: ready food waiting for an agent",
    },
    {
      record: {
        state: "ready",
        delivery_assigned_at: at,
        delivery_picked_up_at: null,
      },
      stage: "assigned_not_picked_up",
      reason: "DT S4: ready food an agent has not collected",
    },
  ] as const)("is $stage ($reason)", ({ record, stage }) => {
    expect(openOrderStage(record)).toBe(stage)
  })
})
