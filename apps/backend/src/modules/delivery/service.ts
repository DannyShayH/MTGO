import { LockMode } from "@medusajs/framework/mikro-orm/core"
import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql"
import type { Context } from "@medusajs/framework/types"
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"
import DeliveryAgent, {
  DeliveryAgentArea,
  DeliveryAgentInvitation,
} from "./models/delivery-agent"
import IntendedDelivery, {
  type AssignmentSource,
  type TerminalOutcome,
} from "./models/intended-delivery"
import DeliveryAttention, {
  type AttentionResolution,
  type AttentionType,
  type ProblemCategory,
} from "./models/delivery-attention"
import DeliveryContactAttempt from "./models/delivery-contact-attempt"
import DeliveryLocation from "./models/delivery-location"

/**
 * The scope of the operations counts of work waiting (#260): deliveries
 * released strictly before `waiting_before` have waited over ten minutes.
 */
export type WorkWaitingFilter = { waiting_before: Date; restaurant_id?: string }

/**
 * A range of handovers (#262): from `starts_at`, inclusive, to `ends_at`,
 * exclusive, optionally of one Restaurant.
 */
export type HandoverPeriod = {
  starts_at: string
  ends_at: string
  restaurant_id?: string
}

/** A database average as a number; no rows averaged is no average. */
const averageOrNull = (value: string | null) =>
  value === null ? null : Number(value)

/** Delivery transit time as the database averages it (#262). */
export type TransitTimeCounts = {
  /** Deliveries handed over in the period with a recorded pickup. */
  included: number
  /** Their average from pickup to handover, null when none is included. */
  average_seconds: number | null
  /** Deliveries handed over in the period without a recorded pickup. */
  no_pickup_time: number
}

/** What the shared assignment rule needs, read under both row locks. */
export type AssignmentFacts = {
  agent: {
    id: string
    status: "pending" | "authorized" | "revoked"
    postal_codes: string[]
    active_order_id: string | null
  }
  delivery: {
    order_id: string
    pickup_postal_code: string
    destination_postal_code: string
    release_at: Date | string
    claim_deadline: Date | string
    assigned_agent_id: string | null
  }
  order_active: boolean
  /** The authenticated actor of this request. */
  actor_id: string
  request_holder: {
    order_id: string
    agent_id: string
    actor_id: string
  } | null
}

export type AssignmentOutcome =
  | { outcome: "assign" }
  | { outcome: "already_assigned" }
  | { outcome: "refused"; code: string }

/**
 * What the shared attention rule needs. The attention and delivery are read
 * under both row locks; `order_active` is read just before them, which is
 * safe because a terminal Order never becomes active again.
 */
export type AttentionRuleFacts = {
  attention: {
    type: AttentionType
    due_at: Date | string
    raised_at: Date | string | null
    resolved_at: Date | string | null
  }
  delivery: {
    assigned_agent_id: string | null
    picked_up_at: Date | string | null
    terminal_outcome: TerminalOutcome | null
  }
  order_active: boolean
}

export type AttentionRuleDecision =
  | { action: "wait" }
  | { action: "keep" }
  | { action: "raise" }
  | { action: "resolve"; resolution: AttentionResolution }

/** The immutable facts of newly accepted work. */
export type EstablishedDelivery = {
  order_id: string
  restaurant_id: string
  restaurant_name: string
  pickup_address: string
  pickup_postal_code: string
  destination_postal_code: string
  order_reference: number
  accepted_at: Date
  /** The Release time: when the work becomes claimable (#299). */
  release_at: Date
  claim_deadline: Date
}

export type AssignmentCommand = {
  order_id: string
  agent_id: string
  /** The authenticated actor: the agent itself, or the operator. */
  actor_id: string
  source: AssignmentSource
  request_id: string
  /** Decided under the Order's guard by the caller. */
  order_active: boolean
  now: Date
  /** When assigned work without pickup needs attention, from its Release time (#163, #299). */
  pickup_attention_due_at: (release_at: Date | string) => Date
}

/** What the pickup rule needs, read under the delivery row lock. */
export type PickupFacts = {
  agent: { id: string; status: "pending" | "authorized" | "revoked" }
  delivery: {
    order_id: string
    assigned_agent_id: string | null
    active_agent_id: string | null
    picked_up_at: Date | string | null
  }
  order: { state: string; ready_at: Date | string | null }
  request_holder: { order_id: string; agent_id: string } | null
}

export type PickupOutcome =
  | { outcome: "pick_up" }
  | { outcome: "already_picked_up" }
  | { outcome: "refused"; code: string }

export type PickupCommand = {
  order_id: string
  agent_id: string
  request_id: string
  /** The Order's state and readiness, read under the Order's guard by the caller. */
  order: { state: string; ready_at: Date | string | null }
  now: Date
  /** When the collected work without delivery needs attention (#163). */
  transit_attention_due_at: Date
}

/** What the arrival rule needs, read under the delivery row lock (#164). */
export type ArrivalFacts = {
  agent: { id: string; status: "pending" | "authorized" | "revoked" }
  delivery: {
    order_id: string
    assigned_agent_id: string | null
    active_agent_id: string | null
    picked_up_at: Date | string | null
    arrived_at: Date | string | null
    terminal_outcome: TerminalOutcome | null
  }
  order_active: boolean
  request_holder: { order_id: string; agent_id: string } | null
}

export type ArrivalOutcome =
  | { outcome: "arrive" }
  | { outcome: "already_arrived" }
  | { outcome: "refused"; code: string }

/** Milestone commands decided under the Order's guard by the caller. */
export type ArrivalCommand = {
  order_id: string
  agent_id: string
  request_id: string
  order_active: boolean
  now: Date
  /** When an unreachable Customer needs attention: arrival plus ten minutes. */
  arrival_attention_due_at: Date
}

/** What the contact-attempt rule needs, read under the delivery row lock (#164). */
export type ContactAttemptFacts = ArrivalFacts & {
  /** How many attempts are already recorded on this delivery. */
  attempt_count: number
}

export type ContactAttemptOutcome =
  | { outcome: "record" }
  | { outcome: "already_recorded" }
  | { outcome: "refused"; code: string }

export type ContactAttemptCommand = {
  order_id: string
  agent_id: string
  request_id: string
  order_active: boolean
  now: Date
}

/** What the location sample rule needs, read under the delivery row lock (#166). */
export type LocationFacts = {
  agent: ArrivalFacts["agent"]
  delivery: Omit<ArrivalFacts["delivery"], "arrived_at">
  order_active: boolean
  /** The retained sample's times, if any. */
  latest: { observed_at: Date | string; received_at: Date | string } | null
  /** When the phone says it measured the new sample. */
  observed_at: Date
}

/**
 * What became of a sample: the rule's decision, or `superseded` when a newer
 * sample was written between the rule's read and this write, so the write's
 * selector kept the newer one. The caller names the refusal.
 */
export type LocationOutcome =
  | { outcome: "record"; observed_at: Date }
  | { outcome: "coalesced" }
  | { outcome: "refused"; code: string }
  | { outcome: "superseded" }

/** One location sample, decided under the Order's guard by the caller. */
export type LocationCommand = MeasuredPosition & {
  order_id: string
  agent_id: string
  observed_at: Date
  order_active: boolean
  now: Date
}

/** A position as the phone measured it (#166): no time, agent or delivery. */
export type MeasuredPosition = {
  latitude: number
  longitude: number
  /** The phone's accuracy radius in meters, when it gave one. */
  accuracy_m: number | null
}

/** The kept sample: the position with its observation and receipt times. */
export type KeptPosition = MeasuredPosition & {
  observed_at: Date | string
  received_at: Date | string
}

/** What a terminal rule needs, read under the delivery row lock. */
export type TerminalFacts = {
  agent: { id: string; status: "pending" | "authorized" | "revoked" } | null
  delivery: {
    order_id: string
    assigned_agent_id: string | null
    active_agent_id: string | null
    picked_up_at: Date | string | null
    terminal_outcome: TerminalOutcome | null
  }
  order_active: boolean
  request_holder: { order_id: string; agent_id: string } | null
}

export type TerminalDecision =
  | { outcome: "end" }
  | { outcome: "already_delivered" }
  | { outcome: "already_ended"; terminal_outcome: TerminalOutcome }
  | { outcome: "refused"; code: string }

export type TerminalCommand = {
  order_id: string
  outcome: TerminalOutcome
  /** The authenticated actor: the delivering agent, an operator, a Customer or `system`. */
  actor_id: string
  /** The delivering agent; only a handover names one. */
  agent_id?: string
  /** The handover's retry identity; only a handover has one. */
  request_id?: string
  /** Decided under the Order's guard by the caller. */
  order_active: boolean
  now: Date
}

/** A delivered handover as restaurant finance checks it (#292, #328). */
export type DeliveredHandover = {
  restaurant_id: string
  order_id: string
  terminal_at: Date
}

class DeliveryModuleService extends MedusaService({
  DeliveryAgent,
  DeliveryAgentArea,
  DeliveryAgentInvitation,
  IntendedDelivery,
  DeliveryAttention,
  DeliveryContactAttempt,
  DeliveryLocation,
}) {
  /** Delivered Order counts grouped within the Delivery module. */
  @InjectManager()
  async statistics(
    range: { from: Date | null; to: Date | null; restaurant_id?: string },
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.manager as EntityManager
    // A null bound leaves that side of the range open.
    const within =
      range.from || range.to
        ? {
            ...(range.from && { $gte: range.from }),
            ...(range.to && { $lt: range.to }),
          }
        : null
    const grouped = async (field: string) => {
      const query = manager
        .createQueryBuilder("IntendedDelivery", "d")
        .select([field])
        .where({
          terminal_outcome: "delivered",
          ...(within && { terminal_at: within }),
          ...(range.restaurant_id && { restaurant_id: range.restaurant_id }),
          deleted_at: null,
        })
        .groupBy([field])
      return query
        .getKnexQuery()
        .count({ count: "d.id" }) as unknown as Promise<
        Record<string, unknown>[]
      >
    }
    const [restaurants, agents] = await Promise.all([
      grouped("restaurant_id"),
      grouped("assigned_agent_id"),
    ])
    return { restaurants, agents }
  }

  /**
   * Counts unended deliveries without an assigned agent (#260), and those
   * released strictly before `waiting_before`, in one query. A delivery only
   * exists for an accepted Order and ends when the Order ends, so these are
   * the Open Orders without a Delivery agent. An accepted cancellation ends
   * the delivery in a second write; if a process stops between the two, the
   * Order counts here until the unassigned deadline sweep ends its delivery.
   */
  @InjectManager()
  async countUnassignedDeliveries(
    input: WorkWaitingFilter,
    @MedusaContext() context: Context = {},
  ): Promise<{ total: number; waiting: number }> {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const query = knex("intended_delivery")
      .whereNull("assigned_agent_id")
      .whereNull("terminal_outcome")
      .whereNull("deleted_at")
      .select(
        knex.raw("count(*) as total"),
        knex.raw("count(*) filter (where release_at < ?) as waiting", [
          input.waiting_before,
        ]),
      )
    if (input.restaurant_id) query.where("restaurant_id", input.restaurant_id)
    const [row] = (await query) as { total: string; waiting: string }[]
    return { total: Number(row.total), waiting: Number(row.waiting) }
  }

  /**
   * Counts outstanding attention by type (#260) with the #49 list's
   * definition: raised, unresolved, on a delivery that has not ended, which
   * stands in for the list's active Order without reading another module.
   * The two differ only if a process stops between an accepted
   * cancellation and the delivery's end, until the next attention sweep
   * resolves the item (at most a minute). Per type, it also
   * counts the items on deliveries still unassigned and released strictly
   * before `waiting_before`, the Orders counted as waiting over ten minutes.
   */
  @InjectManager()
  async countOutstandingAttentionByType(
    input: WorkWaitingFilter,
    @MedusaContext() context: Context = {},
  ): Promise<
    { type: AttentionType; count: number; waiting_unassigned: number }[]
  > {
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const query = knex("delivery_attention as a")
      .join("intended_delivery as d", "d.order_id", "a.order_id")
      .whereNotNull("a.raised_at")
      .whereNull("a.resolved_at")
      .whereNull("a.deleted_at")
      .whereNull("d.terminal_outcome")
      .whereNull("d.deleted_at")
      .select(
        "a.type",
        knex.raw("count(*) as count"),
        knex.raw(
          "count(*) filter (where d.assigned_agent_id is null and d.release_at < ?) as waiting_unassigned",
          [input.waiting_before],
        ),
      )
      .groupBy("a.type")
    if (input.restaurant_id) query.where("d.restaurant_id", input.restaurant_id)
    const rows = (await query) as {
      type: AttentionType
      count: string
      waiting_unassigned: string
    }[]
    return rows.map((row) => ({
      type: row.type,
      count: Number(row.count),
      waiting_unassigned: Number(row.waiting_unassigned),
    }))
  }

  /**
   * Deliveries handed over in a period, from `starts_at` inclusive to
   * `ends_at` exclusive, with the pickup-to-handover columns the transit
   * time per Copenhagen period groups (#262). Selected by handover time, so the
   * delivered handover-time indexes serve it.
   */
  private handedOverIn(manager: EntityManager, input: HandoverPeriod) {
    const knex = manager.getKnex()
    const query = knex("intended_delivery")
      .where("terminal_outcome", "delivered")
      .whereNull("deleted_at")
      .where("terminal_at", ">=", new Date(input.starts_at))
      .where("terminal_at", "<", new Date(input.ends_at))
      .select(
        knex.raw("count(picked_up_at) as included"),
        knex.raw(
          "avg(extract(epoch from terminal_at - picked_up_at)) as average_seconds",
        ),
      )
    if (input.restaurant_id) query.where("restaurant_id", input.restaurant_id)
    return query
  }

  /**
   * Averages Delivery transit time in the database (#262) for each of the
   * given periods, in their order: from the recorded pickup to the handover,
   * for deliveries handed over in the period. A delivery handed over without
   * a recorded pickup is counted as excluded, never averaged as zero. One
   * query however many periods (#330): it reads from the first period's
   * start to the last one's end and counts every period apart.
   */
  @InjectManager()
  async averageTransitTimes(
    periods: Pick<HandoverPeriod, "starts_at" | "ends_at">[],
    scope: Pick<HandoverPeriod, "restaurant_id"> = {},
    @MedusaContext() context: Context = {},
  ): Promise<TransitTimeCounts[]> {
    if (!periods.length) return []
    const manager = context.manager as EntityManager
    const knex = manager.getKnex()
    const bounds = periods.map(({ starts_at, ends_at }) => [
      new Date(starts_at),
      new Date(ends_at),
    ])
    const query = knex("intended_delivery")
      .where("terminal_outcome", "delivered")
      .whereNull("deleted_at")
      .where(
        "terminal_at",
        ">=",
        new Date(Math.min(...bounds.map(([start]) => +start))),
      )
      .where(
        "terminal_at",
        "<",
        new Date(Math.max(...bounds.map(([, end]) => +end))),
      )
    if (scope.restaurant_id) query.where("restaurant_id", scope.restaurant_id)
    bounds.forEach((bound, index) => {
      const handed = "terminal_at >= ? and terminal_at < ?"
      query.select(
        knex.raw(
          `count(picked_up_at) filter (where ${handed}) as included_${index}`,
          bound,
        ),
        knex.raw(
          `avg(extract(epoch from terminal_at - picked_up_at)) filter (where ${handed}) as average_seconds_${index}`,
          bound,
        ),
        knex.raw(
          `count(*) filter (where picked_up_at is null and ${handed}) as no_pickup_time_${index}`,
          bound,
        ),
      )
    })
    const [row] = (await query) as Record<string, string | null>[]
    return periods.map((_, index) => ({
      included: Number(row[`included_${index}`]),
      average_seconds: averageOrNull(row[`average_seconds_${index}`]),
      no_pickup_time: Number(row[`no_pickup_time_${index}`]),
    }))
  }

  /**
   * Averages Delivery transit time per Copenhagen day, ISO week (from
   * Monday) or month of the handover (#262, #267), each as its first date,
   * `YYYY-MM-DD`. A period without handovers is absent; exclusions are
   * counted once for the whole range by `averageTransitTimes`.
   */
  @InjectManager()
  async averageTransitTimeByCopenhagenPeriod(
    input: HandoverPeriod & { unit: "day" | "week" | "month" },
    @MedusaContext() context: Context = {},
  ): Promise<
    { starts_on: string; included: number; average_seconds: number | null }[]
  > {
    const manager = context.manager as EntityManager
    const rows = (await this.handedOverIn(manager, input)
      .select(
        manager
          .getKnex()
          .raw(
            "to_char(date_trunc(?, terminal_at at time zone 'Europe/Copenhagen'), 'YYYY-MM-DD') as starts_on",
            [input.unit],
          ),
      )
      .groupBy("starts_on")) as {
      starts_on: string
      included: string
      average_seconds: string | null
    }[]
    return rows.map((row) => ({
      starts_on: row.starts_on,
      included: Number(row.included),
      average_seconds: averageOrNull(row.average_seconds),
    }))
  }

  /** Fence credential creation against consumption and revocation, even if a lease is lost. */
  @InjectManager()
  @InjectTransactionManager()
  async withPendingInvitation<T>(
    input: { agent_id: string; token: string },
    operation: () => Promise<T>,
    @MedusaContext() context: Context = {},
  ): Promise<T> {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "DeliveryAgent",
      { id: input.agent_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    const [agent] = await this.listDeliveryAgents(
      { id: input.agent_id, status: "pending" },
      { take: 1 },
      context,
    )
    const [invitation] = await this.listDeliveryAgentInvitations(
      { agent_id: input.agent_id, token: input.token },
      { take: 1 },
      context,
    )
    if (
      !locked ||
      !agent ||
      !invitation ||
      new Date(invitation.expires_at).getTime() <= Date.now()
    )
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "invitation_invalid",
        "invitation_invalid",
      )
    return operation()
  }

  /** Revoke without deleting the agent's historical identity. */
  @InjectManager()
  @InjectTransactionManager()
  async revokeAgent(
    input: { agent_id: string; revoked_by: string },
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "DeliveryAgent",
      { id: input.agent_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!locked)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_agent_not_found",
        "delivery_agent_not_found",
      )
    const agent = await this.retrieveDeliveryAgent(input.agent_id, {}, context)
    if (agent.status === "revoked") return
    const invitations = await this.listDeliveryAgentInvitations(
      { agent_id: agent.id },
      { take: null },
      context,
    )
    if (invitations.length)
      await this.deleteDeliveryAgentInvitations(
        invitations.map(({ id }) => id),
        context,
      )
    const revokedAt = new Date()
    await this.updateDeliveryAgents(
      {
        id: agent.id,
        status: "revoked",
        revoked_at: revokedAt,
        revoked_by: input.revoked_by,
        authorization_revision: agent.authorization_revision + 1,
      },
      context,
    )
    // Responsibility and capacity stay with the agent (#159); the operator is
    // told at once, in the same transaction, so no committed revocation of
    // active work lacks its obligation.
    const [active] = await this.listIntendedDeliveries(
      { active_agent_id: agent.id },
      { take: 1, select: ["order_id"] },
      context,
    )
    if (!active) return
    // A repeat returned above, and the unique (order_id, type) index backs it.
    await this.createDeliveryAttentions(
      {
        order_id: active.order_id,
        type: "access_revoked",
        due_at: revokedAt,
        raised_at: revokedAt,
      },
      context,
    )
  }

  /** The locked agent row serializes invitation consumption with access changes. */
  @InjectManager()
  @InjectTransactionManager()
  async consumeInvitation(
    input: { agent_id: string; token: string },
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "DeliveryAgent",
      { id: input.agent_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    const [agent] = await this.listDeliveryAgents(
      { id: input.agent_id, status: "pending" },
      { take: 1 },
      context,
    )
    const [invitation] = await this.listDeliveryAgentInvitations(
      { agent_id: input.agent_id, token: input.token },
      { take: 1 },
      context,
    )
    if (
      !locked ||
      !agent ||
      !invitation ||
      new Date(invitation.expires_at).getTime() <= Date.now()
    )
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "invitation_invalid",
        "invitation_invalid",
      )
    await this.updateDeliveryAgents(
      {
        id: agent.id,
        status: "authorized",
        accepted_at: new Date(),
        authorization_revision: agent.authorization_revision + 1,
      },
      context,
    )
    await this.deleteDeliveryAgentInvitations(invitation.id, context)
  }

  /** Serialize permission replacement with future claims on the agent row. */
  @InjectManager()
  @InjectTransactionManager()
  async replaceApprovedAreas(
    input: {
      agent_id: string
      postal_codes: string[]
      expected_revision?: number
    },
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    const agent = await manager.findOne(
      "DeliveryAgent",
      { id: input.agent_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!agent)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_agent_not_found",
        "delivery_agent_not_found",
      )
    const currentAgent = await this.retrieveDeliveryAgent(
      input.agent_id,
      {},
      context,
    )
    if (
      input.expected_revision !== undefined &&
      currentAgent.authorization_revision !== input.expected_revision
    )
      return null
    const current = await this.listDeliveryAgentAreas(
      { agent_id: input.agent_id },
      { take: null },
      context,
    )
    const desired = new Set(input.postal_codes)
    const existing = new Set(current.map(({ postal_code }) => postal_code))
    const removed = current.filter(
      ({ postal_code }) => !desired.has(postal_code),
    )
    const added = [...desired].filter(
      (postal_code) => !existing.has(postal_code),
    )
    const changed = removed.length > 0 || added.length > 0
    if (removed.length)
      await this.softDeleteDeliveryAgentAreas(
        removed.map(({ id }) => id),
        {},
        context,
      )
    if (added.length)
      await this.createDeliveryAgentAreas(
        added.map((postal_code) => ({ agent_id: input.agent_id, postal_code })),
        context,
      )
    if (changed)
      await this.updateDeliveryAgents(
        {
          id: input.agent_id,
          authorization_revision: currentAgent.authorization_revision + 1,
        },
        context,
      )
    return {
      agent_id: input.agent_id,
      authorization_revision:
        currentAgent.authorization_revision + (changed ? 1 : 0),
      postal_codes: [...desired].sort((a, b) => a.localeCompare(b)),
      previous_postal_codes: current.map(({ postal_code }) => postal_code),
      changed,
    }
  }

  /**
   * The one guarded assignment (#157). In one transaction it locks the agent
   * row (serializing with area changes and revocation), then the delivery
   * row, re-reads the agent's areas, active hold and the retry identity, lets
   * `decide` apply the shared rule and commits responsibility and the
   * active-capacity hold in one update whose selector requires the delivery
   * to be unassigned. The unique `active_agent_id` index backs the
   * one-active-delivery rule even if a lock is lost.
   */
  @InjectManager()
  @InjectTransactionManager()
  async assignDelivery(
    command: AssignmentCommand,
    decide: (facts: AssignmentFacts, now: Date) => AssignmentOutcome,
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    const lockedAgent = await manager.findOne(
      "DeliveryAgent",
      { id: command.agent_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!lockedAgent)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_agent_not_found",
        "delivery_agent_not_found",
      )
    const lockedDelivery = await manager.findOne(
      "IntendedDelivery",
      { order_id: command.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!lockedDelivery)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_not_found",
        "delivery_not_found",
      )
    const agent = await this.retrieveDeliveryAgent(
      command.agent_id,
      {},
      context,
    )
    const [record] = await this.listIntendedDeliveries(
      { order_id: command.order_id },
      { take: 1 },
      context,
    )
    const areas = await this.listDeliveryAgentAreas(
      { agent_id: agent.id },
      { take: null, select: ["postal_code"] },
      context,
    )
    const [active] = await this.listIntendedDeliveries(
      { active_agent_id: agent.id },
      { take: 1, select: ["order_id"] },
      context,
    )
    const [holder] = await this.listIntendedDeliveries(
      { assignment_request_id: command.request_id },
      { take: 1, select: ["order_id", "assigned_agent_id", "assigned_by"] },
      context,
    )
    const outcome = decide(
      {
        agent: {
          id: agent.id,
          status: agent.status,
          postal_codes: areas.map(({ postal_code }) => postal_code),
          active_order_id: active?.order_id ?? null,
        },
        delivery: record,
        order_active: command.order_active,
        actor_id: command.actor_id,
        // A retry identity is only ever stored with its assignment.
        request_holder: holder
          ? {
              order_id: holder.order_id,
              agent_id: holder.assigned_agent_id as string,
              actor_id: holder.assigned_by as string,
            }
          : null,
      },
      command.now,
    )
    if (outcome.outcome !== "assign") return { outcome, delivery: record }
    const [updated] = await this.updateIntendedDeliveries(
      {
        selector: { id: record.id, assigned_agent_id: null },
        data: {
          assigned_agent_id: agent.id,
          active_agent_id: agent.id,
          assigned_at: command.now,
          assigned_by: command.actor_id,
          assignment_source: command.source,
          assignment_request_id: command.request_id,
        },
      },
      context,
    )
    if (!updated)
      return {
        outcome: {
          outcome: "refused",
          code: "delivery_already_assigned",
        } as AssignmentOutcome,
        delivery: record,
      }
    // The valid assignment ends the unassigned condition and begins the
    // stalled-collection obligation (#163) in the same commit, so no
    // committed assignment lacks it. Assignment happens once per Order.
    await this.resolveAttention(
      {
        order_id: command.order_id,
        type: ["unassigned"],
        now: command.now,
        resolution: "assigned",
      },
      context,
    )
    await this.createDeliveryAttentions(
      {
        order_id: command.order_id,
        type: "assigned_without_pickup",
        due_at: command.pickup_attention_due_at(record.release_at),
      },
      context,
    )
    return { outcome, delivery: updated }
  }

  /**
   * Establish accepted work and its unassigned attention obligation in one
   * transaction (#158), so no committed delivery lacks its obligation.
   */
  @InjectManager()
  @InjectTransactionManager()
  async establishDelivery(
    input: {
      delivery: EstablishedDelivery
      unassigned_attention_due_at: Date
    },
    @MedusaContext() context: Context = {},
  ) {
    const record = await this.createIntendedDeliveries(input.delivery, context)
    await this.createDeliveryAttentions(
      {
        order_id: input.delivery.order_id,
        type: "unassigned",
        due_at: input.unassigned_attention_due_at,
      },
      context,
    )
    return record
  }

  /** Resolve the Order's outstanding attention, of the given types or all. */
  @InjectTransactionManager()
  private async resolveAttention(
    input: {
      order_id: string
      type?: AttentionType[]
      now: Date
      resolution: AttentionResolution
    },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateDeliveryAttentions(
      {
        selector: {
          order_id: input.order_id,
          resolved_at: null,
          ...(input.type ? { type: input.type } : {}),
        },
        data: { resolved_at: input.now, resolution: input.resolution },
      },
      context,
    )
  }

  /**
   * Store one attention obligation per Order and condition (#158). Safe to
   * repeat and to race: the unique `(order_id, type)` index keeps one record,
   * and an existing record keeps its original deadline.
   */
  async scheduleAttention(input: {
    order_id: string
    type: AttentionType
    due_at: Date
  }) {
    const existing = async () =>
      (
        await this.listDeliveryAttentions(
          { order_id: input.order_id, type: input.type },
          { take: 1 },
        )
      )[0]
    const found = await existing()
    if (found) return { attention: found, isCreated: false }
    try {
      return {
        attention: await this.createDeliveryAttentions(input),
        isCreated: true,
      }
    } catch (error) {
      const concurrent = await existing()
      if (concurrent) return { attention: concurrent, isCreated: false }
      throw error
    }
  }

  /** Record the responsible agent's first problem while holding the delivery row. */
  @InjectManager()
  @InjectTransactionManager()
  async reportProblem(
    input: {
      order_id: string
      agent_id: string
      order_active: boolean
      category: ProblemCategory
      note: string | null
      now: Date
    },
    @MedusaContext() context: Context = {},
  ) {
    const { record, facts } = await this.lockMilestoneFacts(input, context)
    if (facts.agent.status !== "authorized")
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "delivery_agent_access_revoked",
        "delivery_agent_access_revoked",
      )
    if (
      !input.order_active ||
      record.terminal_outcome ||
      !record.assigned_agent_id
    )
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "delivery_not_active",
        "delivery_not_active",
      )
    if (
      record.assigned_agent_id !== input.agent_id ||
      record.active_agent_id !== input.agent_id
    )
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "delivery_not_responsible",
        "delivery_not_responsible",
      )
    const [existing] = await this.listDeliveryAttentions(
      { order_id: input.order_id, type: "agent_reported_problem" },
      { take: 1 },
      context,
    )
    if (existing) return { attention: existing, isCreated: false }
    const attention = await this.createDeliveryAttentions(
      {
        order_id: input.order_id,
        type: "agent_reported_problem",
        due_at: input.now,
        raised_at: input.now,
        category: input.category,
        note: input.note,
        reported_by: input.agent_id,
      },
      context,
    )
    return { attention, isCreated: true }
  }

  /**
   * Apply the attention rule to one obligation (#158). It locks the delivery
   * row, then the attention row, the order `assignDelivery` takes them, so a
   * sweep and an assignment serialize and cannot leave unassigned attention
   * outstanding on assigned work. `raised_at` records the processing time;
   * `due_at` is never changed.
   */
  @InjectManager()
  @InjectTransactionManager()
  async reconcileAttention(
    input: { attention_id: string; order_active: boolean; now: Date },
    decide: (facts: AttentionRuleFacts, now: Date) => AttentionRuleDecision,
    @MedusaContext() context: Context = {},
  ): Promise<AttentionRuleDecision> {
    const manager = context.transactionManager as EntityManager
    const attention = await this.retrieveDeliveryAttention(
      input.attention_id,
      {},
      context,
    )
    await manager.findOne(
      "IntendedDelivery",
      { order_id: attention.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    await manager.findOne(
      "DeliveryAttention",
      { id: attention.id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    const current = await this.retrieveDeliveryAttention(
      attention.id,
      {},
      context,
    )
    const [record] = await this.listIntendedDeliveries(
      { order_id: attention.order_id },
      {
        take: 1,
        select: ["assigned_agent_id", "picked_up_at", "terminal_outcome"],
      },
      context,
    )
    const decision = decide(
      {
        attention: current,
        // Attention without its delivery cannot be assigned work.
        delivery: {
          assigned_agent_id: record?.assigned_agent_id ?? null,
          picked_up_at: record?.picked_up_at ?? null,
          terminal_outcome: record?.terminal_outcome ?? null,
        },
        order_active: input.order_active && !!record,
      },
      input.now,
    )
    if (decision.action === "raise")
      await this.updateDeliveryAttentions(
        { id: current.id, raised_at: input.now },
        context,
      )
    if (decision.action === "resolve")
      await this.updateDeliveryAttentions(
        {
          id: current.id,
          resolved_at: input.now,
          resolution: decision.resolution,
        },
        context,
      )
    return decision
  }

  /**
   * The one guarded pickup write (#160). In one transaction it locks the
   * delivery row, re-reads responsibility, the recorded milestone and the
   * retry identity, lets `decide` apply the shared rule and records the
   * milestone in one update whose selector requires it to be unrecorded and
   * the agent to still hold the delivery. A lost race reports
   * `delivery_changed` instead of writing.
   */
  @InjectManager()
  @InjectTransactionManager()
  async recordPickup(
    command: PickupCommand,
    decide: (facts: PickupFacts) => PickupOutcome,
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "IntendedDelivery",
      { order_id: command.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!locked)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_not_found",
        "delivery_not_found",
      )
    const [record] = await this.listIntendedDeliveries(
      { order_id: command.order_id },
      { take: 1 },
      context,
    )
    const [agent] = await this.listDeliveryAgents(
      { id: command.agent_id },
      { take: 1, select: ["id", "status"] },
      context,
    )
    const [holder] = await this.listIntendedDeliveries(
      { pickup_request_id: command.request_id },
      { take: 1, select: ["order_id", "picked_up_by"] },
      context,
    )
    const outcome = decide({
      agent: agent ?? { id: command.agent_id, status: "revoked" },
      delivery: record,
      order: command.order,
      // A retry identity is only ever stored with its pickup.
      request_holder: holder
        ? { order_id: holder.order_id, agent_id: holder.picked_up_by as string }
        : null,
    })
    if (outcome.outcome !== "pick_up") return { outcome, delivery: record }
    const [updated] = await this.updateIntendedDeliveries(
      {
        selector: {
          id: record.id,
          picked_up_at: null,
          active_agent_id: command.agent_id,
        },
        data: {
          picked_up_at: command.now,
          picked_up_by: command.agent_id,
          pickup_request_id: command.request_id,
          native_sync_queued_at: command.now,
        },
      },
      context,
    )
    if (!updated)
      return {
        outcome: {
          outcome: "refused",
          code: "delivery_changed",
        } as PickupOutcome,
        delivery: record,
      }
    // Collection ends stalled-collection attention and begins the transit
    // obligation (#163) in the same commit. Pickup is recorded once.
    await this.resolveAttention(
      {
        order_id: command.order_id,
        type: ["assigned_without_pickup"],
        now: command.now,
        resolution: "picked_up",
      },
      context,
    )
    await this.createDeliveryAttentions(
      {
        order_id: command.order_id,
        type: "in_transit_without_delivery",
        due_at: command.transit_attention_due_at,
      },
      context,
    )
    return { outcome, delivery: updated }
  }

  /** Lock the delivery row and read it with the agent, for a milestone rule. */
  @InjectTransactionManager()
  private async lockMilestoneFacts(
    command: { order_id: string; agent_id: string; order_active: boolean },
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "IntendedDelivery",
      { order_id: command.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!locked)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_not_found",
        "delivery_not_found",
      )
    const [record] = await this.listIntendedDeliveries(
      { order_id: command.order_id },
      { take: 1 },
      context,
    )
    const [agent] = await this.listDeliveryAgents(
      { id: command.agent_id },
      { take: 1, select: ["id", "status"] },
      context,
    )
    return {
      record,
      facts: {
        agent: agent ?? { id: command.agent_id, status: "revoked" as const },
        delivery: record,
        order_active: command.order_active,
      },
    }
  }

  /**
   * The one guarded arrival write (#164). In one transaction it locks the
   * delivery row, re-reads responsibility, the recorded milestone and the
   * retry identity, lets `decide` apply the shared rule and records the
   * milestone in one update whose selector requires it to be unrecorded and
   * the agent to still hold the delivery. The same commit stores the
   * unreachable-Customer obligation, so no committed arrival lacks it.
   */
  @InjectManager()
  @InjectTransactionManager()
  async recordArrival(
    command: ArrivalCommand,
    decide: (facts: ArrivalFacts) => ArrivalOutcome,
    @MedusaContext() context: Context = {},
  ) {
    const { record, facts } = await this.lockMilestoneFacts(command, context)
    const [holder] = await this.listIntendedDeliveries(
      { arrival_request_id: command.request_id },
      { take: 1, select: ["order_id", "arrived_by"] },
      context,
    )
    const outcome = decide({
      ...facts,
      // A retry identity is only ever stored with its arrival.
      request_holder: holder
        ? { order_id: holder.order_id, agent_id: holder.arrived_by as string }
        : null,
    })
    if (outcome.outcome !== "arrive") return { outcome, delivery: record }
    const [updated] = await this.updateIntendedDeliveries(
      {
        selector: {
          id: record.id,
          arrived_at: null,
          terminal_outcome: null,
          active_agent_id: command.agent_id,
        },
        data: {
          arrived_at: command.now,
          arrived_by: command.agent_id,
          arrival_request_id: command.request_id,
        },
      },
      context,
    )
    if (!updated)
      return {
        outcome: {
          outcome: "refused",
          code: "delivery_changed",
        } as ArrivalOutcome,
        delivery: record,
      }
    // Arrival is recorded once, so is its obligation.
    await this.createDeliveryAttentions(
      {
        order_id: command.order_id,
        type: "arrived_without_handover",
        due_at: command.arrival_attention_due_at,
      },
      context,
    )
    return { outcome, delivery: updated }
  }

  /**
   * Records one contact attempt (#164). Under the delivery row lock it
   * re-reads responsibility, the attempts so far and the retry identity and
   * lets `decide` apply the shared rule, so competing repeats of one attempt
   * store it once and the bound holds. The unique `request_id` index backs
   * it even if a lock is lost.
   */
  @InjectManager()
  @InjectTransactionManager()
  async recordContactAttempt(
    command: ContactAttemptCommand,
    decide: (facts: ContactAttemptFacts) => ContactAttemptOutcome,
    @MedusaContext() context: Context = {},
  ) {
    const { facts } = await this.lockMilestoneFacts(command, context)
    const [holder] = await this.listDeliveryContactAttempts(
      { request_id: command.request_id },
      { take: 1, select: ["order_id", "agent_id"] },
      context,
    )
    const [, attempt_count] = await this.listAndCountDeliveryContactAttempts(
      { order_id: command.order_id },
      { take: 1, select: ["id"] },
      context,
    )
    const outcome = decide({
      ...facts,
      attempt_count,
      request_holder: holder ?? null,
    })
    if (outcome.outcome === "record")
      await this.createDeliveryContactAttempts(
        {
          order_id: command.order_id,
          agent_id: command.agent_id,
          request_id: command.request_id,
          attempted_at: command.now,
        },
        context,
      )
    return { outcome }
  }

  /**
   * Replaces the latest location sample (#166). Under the delivery row lock,
   * the lock `endDelivery` takes, it re-reads responsibility and the retained
   * sample and lets `decide` apply the shared rule, so a sample racing the
   * terminal outcome is either stored before it (and then deleted with it)
   * or refused after it. The write's selector requires the retained sample
   * to be older, and the unique `order_id` index keeps one sample per Order.
   */
  @InjectManager()
  @InjectTransactionManager()
  async recordLocation<
    Decision extends Exclude<LocationOutcome, { outcome: "superseded" }>,
  >(
    command: LocationCommand,
    decide: (facts: LocationFacts, now: Date) => Decision,
    @MedusaContext() context: Context = {},
  ) {
    const { facts } = await this.lockMilestoneFacts(command, context)
    const [latest] = await this.listDeliveryLocations(
      { order_id: command.order_id },
      { take: 1 },
      context,
    )
    const outcome = decide(
      {
        agent: facts.agent,
        delivery: facts.delivery,
        order_active: facts.order_active,
        latest: latest ?? null,
        observed_at: command.observed_at,
      },
      command.now,
    )
    if (outcome.outcome !== "record")
      return { outcome, location: latest, previous: null }
    const sample = {
      latitude: command.latitude,
      longitude: command.longitude,
      accuracy_m: command.accuracy_m,
      observed_at: outcome.observed_at,
      received_at: command.now,
    }
    if (!latest) {
      const location = await this.createDeliveryLocations(
        { ...sample, order_id: command.order_id, revision: 1 },
        context,
      )
      return { outcome, location, previous: null }
    }
    const [location] = await this.updateDeliveryLocations(
      {
        selector: {
          id: latest.id,
          observed_at: { $lt: outcome.observed_at },
        },
        data: { ...sample, revision: latest.revision + 1 },
      },
      context,
    )
    if (!location)
      return {
        outcome: { outcome: "superseded" as const },
        location: latest,
        previous: null,
      }
    return { outcome, location, previous: latest }
  }

  /**
   * Undoes one accepted sample (#166), for the workflow's compensation:
   * under the delivery row lock, and only while the kept sample is still the
   * one that write stored (its `revision`). Then the previous sample comes
   * back, or none if there was none. A newer sample or the terminal
   * outcome's deletion already replaced it and is left alone, so this never
   * brings a coordinate back after the delivery ended.
   */
  @InjectManager()
  @InjectTransactionManager()
  async restoreLocation(
    input: {
      order_id: string
      revision: number
      previous: KeptPosition | null
    },
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    await manager.findOne(
      "IntendedDelivery",
      { order_id: input.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    const [written] = await this.listDeliveryLocations(
      { order_id: input.order_id, revision: input.revision },
      { take: 1, select: ["id"] },
      context,
    )
    if (!written) return
    if (!input.previous) {
      await this.deleteDeliveryLocations(written.id, context)
      return
    }
    const { latitude, longitude, accuracy_m } = input.previous
    await this.updateDeliveryLocations(
      {
        id: written.id,
        latitude,
        longitude,
        accuracy_m,
        observed_at: new Date(input.previous.observed_at),
        received_at: new Date(input.previous.received_at),
        // The kept sample changed again, so the revision still moves on.
        revision: input.revision + 1,
      },
      context,
    )
  }

  /**
   * Records the one trip measurement (#191). The selector requires it to be
   * unmeasured, so a retry or a concurrent attempt never changes it.
   */
  @InjectManager()
  async recordTrip(
    input: {
      order_id: string
      pickup: { latitude: number; longitude: number } | null
      destination: { latitude: number; longitude: number } | null
      trip_distance_m: number | null
      trip_duration_s: number | null
      measured_at: Date
    },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: { order_id: input.order_id, trip_measured_at: null },
        data: {
          pickup_latitude: input.pickup?.latitude ?? null,
          pickup_longitude: input.pickup?.longitude ?? null,
          destination_latitude: input.destination?.latitude ?? null,
          destination_longitude: input.destination?.longitude ?? null,
          trip_distance_m: input.trip_distance_m,
          trip_duration_s: input.trip_duration_s,
          trip_measured_at: input.measured_at,
        },
      },
      context,
    )
  }

  /**
   * The one terminal transition (#161), shared by the agent's handover, the
   * Order's authoritative cancellation and #49's operator-confirmed failure.
   * In one transaction it locks the delivery row, re-reads it, the agent and
   * the retry identity, lets `decide` apply the caller's rule and commits the
   * outcome together with the release of the active-capacity hold, in one
   * update whose selector requires the delivery to be unended. Responsibility
   * and earlier milestones are kept. A lost race reports `delivery_changed`.
   */
  @InjectManager()
  @InjectTransactionManager()
  async endDelivery(
    command: TerminalCommand,
    decide: (facts: TerminalFacts) => TerminalDecision,
    @MedusaContext() context: Context = {},
  ) {
    const manager = context.transactionManager as EntityManager
    const locked = await manager.findOne(
      "IntendedDelivery",
      { order_id: command.order_id, deleted_at: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!locked)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "delivery_not_found",
        "delivery_not_found",
      )
    const [record] = await this.listIntendedDeliveries(
      { order_id: command.order_id },
      { take: 1 },
      context,
    )
    const [agent] = command.agent_id
      ? await this.listDeliveryAgents(
          { id: command.agent_id },
          { take: 1, select: ["id", "status"] },
          context,
        )
      : []
    const [holder] = command.request_id
      ? await this.listIntendedDeliveries(
          { handover_request_id: command.request_id },
          { take: 1, select: ["order_id", "terminal_by"] },
          context,
        )
      : []
    const decision = decide({
      agent: command.agent_id
        ? (agent ?? { id: command.agent_id, status: "revoked" })
        : null,
      delivery: record,
      order_active: command.order_active,
      // A retry identity is only ever stored with its handover.
      request_holder: holder
        ? { order_id: holder.order_id, agent_id: holder.terminal_by as string }
        : null,
    })
    if (decision.outcome !== "end") return { decision, delivery: record }
    const delivered = command.outcome === "delivered"
    const [updated] = await this.updateIntendedDeliveries(
      {
        selector: {
          id: record.id,
          terminal_outcome: null,
          // A handover must still hold the agent's capacity.
          ...(delivered ? { active_agent_id: command.agent_id } : {}),
        },
        data: {
          terminal_outcome: command.outcome,
          terminal_at: command.now,
          terminal_by: command.actor_id,
          active_agent_id: null,
          ...(delivered
            ? {
                handover_request_id: command.request_id ?? null,
                native_sync_queued_at: command.now,
              }
            : {}),
        },
      },
      context,
    )
    if (!updated)
      return {
        decision: {
          outcome: "refused",
          code: "delivery_changed",
        } as TerminalDecision,
        delivery: record,
      }
    // Sharing ends with the work (#166): the retained coordinate is deleted,
    // not soft-deleted, in the terminal commit. Milestones stay.
    await this.deleteDeliveryLocations({ order_id: command.order_id }, context)
    // Ended work makes every outstanding condition obsolete (#163). The
    // outcome itself is never derived from attention.
    await this.resolveAttention(
      {
        order_id: command.order_id,
        now: command.now,
        resolution: delivered ? "delivered" : "order_ended",
      },
      context,
    )
    return { decision, delivery: updated }
  }

  /** Records the native delivered marking once. */
  @InjectManager()
  async recordNativeDelivered(
    input: { order_id: string; now: Date },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: { order_id: input.order_id, native_delivered_at: null },
        data: { native_delivered_at: input.now },
      },
      context,
    )
  }

  /**
   * Marks the terminal outcome as recorded on the Order's kitchen record
   * (#204), once; the recovery sweep stops reading it.
   */
  @InjectManager()
  async markOrderOutcomeRecorded(
    input: { order_id: string; now: Date },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: {
          order_id: input.order_id,
          terminal_outcome: { $ne: null },
          order_outcome_recorded_at: null,
        },
        data: { order_outcome_recorded_at: input.now },
      },
      context,
    )
  }

  /** Marks a pickup as recorded on the Order's kitchen record (#254). */
  @InjectManager()
  async markOrderPickupRecorded(
    input: { order_id: string; now: Date },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: {
          order_id: input.order_id,
          picked_up_at: { $ne: null },
          order_pickup_recorded_at: null,
        },
        data: { order_pickup_recorded_at: input.now },
      },
      context,
    )
  }

  /** Marks an assignment as recorded on the Order's kitchen record (#259). */
  @InjectManager()
  async markOrderAssignmentRecorded(
    input: { order_id: string; now: Date },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: {
          order_id: input.order_id,
          assigned_at: { $ne: null },
          order_assignment_recorded_at: null,
        },
        data: { order_assignment_recorded_at: input.now },
      },
      context,
    )
  }

  /** Records the native fulfillment once; a later write never replaces it. */
  @InjectManager()
  async recordNativePickup(
    input: { order_id: string; fulfillment_id: string },
    @MedusaContext() context: Context = {},
  ) {
    await this.updateIntendedDeliveries(
      {
        selector: { order_id: input.order_id, native_fulfillment_id: null },
        data: { native_fulfillment_id: input.fulfillment_id },
      },
      context,
    )
  }

  /**
   * The Restaurants' delivered handovers before `before`, as plain rows in
   * Order id order (#292): a statement's earlier-month warnings check every
   * handover ever, so they are selected as three columns, never loaded as
   * entities (#328).
   */
  @InjectManager()
  async listDeliveredHandovers(
    filter: {
      restaurant_id: string[]
      before: Date
    },
    @MedusaContext() context: Context = {},
  ): Promise<DeliveredHandover[]> {
    if (!filter.restaurant_id.length) return []
    const knex = (context.manager as EntityManager).getKnex()
    return (await knex("intended_delivery")
      .select("restaurant_id", "order_id", "terminal_at")
      .where("terminal_outcome", "delivered")
      .whereNull("deleted_at")
      .whereRaw("restaurant_id = any(?)", [filter.restaurant_id])
      .where("terminal_at", "<", filter.before)
      .orderBy("order_id")) as DeliveredHandover[]
  }
}

export default DeliveryModuleService
