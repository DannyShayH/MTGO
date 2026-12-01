import {
  createWorkflow,
  transform,
  WorkflowData,
  WorkflowResponse,
  when,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  emitEventStep,
  releaseLockStep,
  setAuthAppMetadataStep,
} from "@medusajs/medusa/core-flows"
import {
  retrievePartnerRestaurantStep,
  retrieveRestaurantDetailStep,
} from "../restaurants/steps/read-restaurants"
import { restaurantLock } from "../restaurants/restaurant-lock"
import { staffEmailLockKey } from "./locks"
import { changeRestaurantOpeningStep } from "../restaurants/steps/change-opening"
import { changeRestaurantCuisinesStep } from "../restaurants/steps/change-cuisines"
import { changeRestaurantDescriptionStep } from "../restaurants/steps/change-description"
import {
  HistoryEntryInput,
  recordRestaurantHistoryEntriesStep,
} from "../restaurants/steps/history"
import { RESTAURANT_CLOSED, RESTAURANT_OPENED } from "../restaurants"
import { assertOwnRestaurantStep } from "./steps/own-restaurant"
import {
  AuthorizedStaffInput,
  createAuthorizedStaffStep,
} from "./steps/create-authorized-staff"
import { retrieveAuthorizedStaffStep } from "./steps/retrieve-authorized-staff"
import { RevokeStaffInput, revokeStaffStep } from "./steps/revoke-staff"
import {
  assertAcceptingLoginStep,
  assertStaffEmailAvailableStep,
  authorizeInvitedStaffStep,
  cancelStaffInvitationStep,
  createPendingStaffStep,
  createStaffInvitationStep,
  IssuedStaffInvitation,
  PendingStaffInput,
  resendStaffInvitationStep,
  retrieveUsableStaffInvitationStep,
  sendStaffInvitationEmailStep,
  StaffInvitationInput,
} from "./steps/staff-invitations"

export const RESTAURANT_STAFF_ACTOR = "restaurant_staff"

/**
 * Makes an existing email and password identity authorized staff of a
 * Restaurant. Used by the demonstration seed until invitations exist (#74).
 */
export const createAuthorizedStaffWorkflow = createWorkflow(
  "create-authorized-staff",
  function (input: AuthorizedStaffInput & { auth_identity_id: string }) {
    const details = transform({ input }, ({ input }) => ({
      restaurant_id: input.restaurant_id,
      name: input.name,
      email: input.email,
    }))
    const id = createAuthorizedStaffStep(details)
    const metadata = transform({ input, id }, ({ input, id }) => ({
      authIdentityId: input.auth_identity_id,
      actorType: RESTAURANT_STAFF_ACTOR,
      value: id,
    }))
    setAuthAppMetadataStep(metadata)
    return new WorkflowResponse({ id })
  },
)

export const retrieveAuthorizedStaffWorkflow = createWorkflow(
  "retrieve-authorized-staff",
  function (input: { staff_id: string }) {
    return new WorkflowResponse(retrieveAuthorizedStaffStep(input))
  },
)

/** Invite and resend answer with the staff member, the link and the whole Restaurant. */
const withRestaurant = (
  issued: WorkflowData<IssuedStaffInvitation>,
  restaurant: ReturnType<typeof retrieveRestaurantDetailStep>,
) =>
  transform({ issued, restaurant }, ({ issued, restaurant }) => ({
    ...issued,
    restaurant,
  }))

/** Invite and resend email the link to the invited person (issue #225). */
const emailInvitation = (
  issued: WorkflowData<IssuedStaffInvitation>,
  restaurant: ReturnType<typeof retrieveRestaurantDetailStep>,
) =>
  sendStaffInvitationEmailStep(
    transform({ issued, restaurant }, ({ issued, restaurant }) => ({
      issued,
      restaurant_name: restaurant.name,
    })),
  )

/** Invites a person as pending staff, emails them the one-time invite link and returns it (ADR-0008). */
export const inviteRestaurantStaffWorkflow = createWorkflow(
  "invite-restaurant-staff",
  function (input: StaffInvitationInput) {
    // The email must be free across every Restaurant, so it gets a lock too.
    // The Restaurant's key first, then the email's, one acquire each (#195):
    // one acquire of both keeps the key it got when the other is busy, and
    // then cannot take it again on retry. A timed-out wait for the email
    // fails the workflow, whose compensation releases the Restaurant's key.
    const locks = transform({ input }, ({ input }) => {
      const restaurant = restaurantLock(input.restaurant_id)
      const email = staffEmailLockKey(input.email)
      return {
        restaurant,
        email: { ...restaurant, key: email },
        both: { ...restaurant, key: [restaurant.key, email] },
      }
    })
    acquireLockStep(locks.restaurant)
    acquireLockStep(locks.email).config({ name: "acquire-staff-email-lock" })
    assertStaffEmailAvailableStep({ email: input.email })
    const staff = createPendingStaffStep(input)
    const issued = createStaffInvitationStep(staff)
    releaseLockStep(locks.both)
    const restaurant = retrieveRestaurantDetailStep({ id: input.restaurant_id })
    emailInvitation(issued, restaurant)
    return new WorkflowResponse(withRestaurant(issued, restaurant))
  },
)

export const resendStaffInvitationWorkflow = createWorkflow(
  "resend-staff-invitation",
  function (input: PendingStaffInput) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    const issued = resendStaffInvitationStep(input)
    releaseLockStep(lock)
    const restaurant = retrieveRestaurantDetailStep({ id: input.restaurant_id })
    emailInvitation(issued, restaurant)
    return new WorkflowResponse(withRestaurant(issued, restaurant))
  },
)

export const cancelStaffInvitationWorkflow = createWorkflow(
  "cancel-staff-invitation",
  function (input: PendingStaffInput) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    cancelStaffInvitationStep(input)
    releaseLockStep(lock)
    return new WorkflowResponse({
      restaurant: retrieveRestaurantDetailStep({ id: input.restaurant_id }),
    })
  },
)

/**
 * Revokes a staff member's access from their next request (ADR-0017). Their
 * login keeps its staff id, so signing in again is refused the same way.
 * Participation and opening do not change.
 */
export const revokeRestaurantStaffWorkflow = createWorkflow(
  "revoke-restaurant-staff",
  function (input: RevokeStaffInput) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    revokeStaffStep(input)
    releaseLockStep(lock)
    return new WorkflowResponse({
      restaurant: retrieveRestaurantDetailStep({ id: input.restaurant_id }),
    })
  },
)

/** The public invitation page: who is invited, to which Restaurant (ADR-0017). */
export const retrieveStaffInvitationWorkflow = createWorkflow(
  "retrieve-staff-invitation",
  function (input: { token: string }) {
    const opened = retrieveUsableStaffInvitationStep(input)
    return new WorkflowResponse({
      invitation: transform({ opened }, ({ opened }) => ({
        restaurant: opened.restaurant,
        staff: opened.staff,
      })),
    })
  },
)

/**
 * Accepts an invitation as Medusa's admin invite accept does: the partner app
 * has registered an email and password login, and this makes it authorized
 * staff by storing the staff id in the login's app metadata (ADR-0008).
 */
export const acceptStaffInvitationWorkflow = createWorkflow(
  "accept-staff-invitation",
  function (input: {
    token: string
    auth_identity_id: string
    actor_id?: string
  }) {
    const opened = retrieveUsableStaffInvitationStep({ token: input.token })
    const login = transform({ input, opened }, ({ input, opened }) => ({
      auth_identity_id: input.auth_identity_id,
      actor_id: input.actor_id,
      email: opened.staff.email,
    }))
    assertAcceptingLoginStep(login)
    const lock = transform({ opened }, ({ opened }) =>
      restaurantLock(opened.restaurant_id),
    )
    acquireLockStep(lock)
    const staff = transform({ input, opened }, ({ input, opened }) => ({
      staff_id: opened.staff_id,
      token: input.token,
    }))
    authorizeInvitedStaffStep(staff)
    const metadata = transform({ input, opened }, ({ input, opened }) => ({
      authIdentityId: input.auth_identity_id,
      actorType: RESTAURANT_STAFF_ACTOR,
      value: opened.staff_id,
    }))
    setAuthAppMetadataStep(metadata)
    releaseLockStep(lock)
    return new WorkflowResponse(retrieveAuthorizedStaffStep(staff))
  },
)

/** Staff read only their own Restaurant (spec story 53). */
export const retrievePartnerRestaurantWorkflow = createWorkflow(
  "retrieve-partner-restaurant",
  function (input: { id: string; staff_id: string }) {
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const scope = transform({ input, current }, ({ input, current }) => ({
      id: input.id,
      staff_restaurant_id: current.restaurant.id,
    }))
    return new WorkflowResponse({
      restaurant: retrievePartnerRestaurantStep(scope),
    })
  },
)

/**
 * Opening and closing by staff share one shape (spec stories 49-52): under the
 * Restaurant's lock, so revocation and deactivation cannot race them, the
 * staff member is checked again, then the change is recorded with them as the
 * actor and announced. Asking for the current state records and emits nothing.
 */
const changeRestaurantOpeningWorkflow = (isOpening: boolean) => {
  const name = isOpening ? "open-restaurant" : "close-restaurant"
  const eventName = isOpening ? RESTAURANT_OPENED : RESTAURANT_CLOSED
  return createWorkflow(
    name,
    function (input: { restaurant_id: string; staff_id: string }) {
      const lock = transform({ input }, ({ input }) =>
        restaurantLock(input.restaurant_id),
      )
      acquireLockStep(lock)
      const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
      const scope = transform({ input, current }, ({ input, current }) => ({
        id: input.restaurant_id,
        staff_restaurant_id: current.restaurant.id,
      }))
      assertOwnRestaurantStep(scope)
      const opening = changeRestaurantOpeningStep({
        restaurant_id: input.restaurant_id,
        is_opening: isOpening,
      })
      const history = transform(
        { input, opening },
        ({ input, opening }): { entries: HistoryEntryInput[] } => ({
          entries: opening.kind
            ? [
                {
                  restaurant_id: input.restaurant_id,
                  kind: opening.kind,
                  actor: { type: "restaurant_staff", id: input.staff_id },
                },
              ]
            : [],
        }),
      )
      when({ history }, ({ history }) => history.entries.length > 0).then(
        () => {
          recordRestaurantHistoryEntriesStep(history)
          emitEventStep({ eventName, data: { id: input.restaurant_id } })
        },
      )
      releaseLockStep(lock)
      return new WorkflowResponse({
        restaurant: retrievePartnerRestaurantStep(scope),
      })
    },
  )
}

/** Staff open their active Restaurant; an inactive one is refused with restaurant_inactive_cannot_open. */
export const openRestaurantWorkflow = changeRestaurantOpeningWorkflow(true)
/** Staff close their Restaurant; operators close only by deactivating. */
export const closeRestaurantWorkflow = changeRestaurantOpeningWorkflow(false)

/**
 * Staff choose their own Restaurant's cuisines from the fixed list (#279).
 * Under the Restaurant's lock the staff member is checked again; another
 * Restaurant answers NOT_FOUND. The homepage shows the choice on its next
 * read.
 */
export const changeOwnRestaurantCuisinesWorkflow = createWorkflow(
  "change-own-restaurant-cuisines",
  function (input: {
    restaurant_id: string
    staff_id: string
    cuisines: string[]
  }) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const scope = transform({ input, current }, ({ input, current }) => ({
      id: input.restaurant_id,
      staff_restaurant_id: current.restaurant.id,
    }))
    assertOwnRestaurantStep(scope)
    const changed = changeRestaurantCuisinesStep({
      restaurant_id: input.restaurant_id,
      cuisines: input.cuisines,
    })
    releaseLockStep(lock)
    return new WorkflowResponse(changed)
  },
)

/**
 * Staff write their own Restaurant's Danish and English descriptions (#284).
 * Under the Restaurant's lock the staff member is checked again; another
 * Restaurant answers NOT_FOUND. A real change is recorded in the Restaurant's
 * history with the staff member as the actor; saving the same texts records
 * nothing. The menu shows the change on its next read.
 */
export const changeOwnRestaurantDescriptionWorkflow = createWorkflow(
  "change-own-restaurant-description",
  function (input: {
    restaurant_id: string
    staff_id: string
    description_da: string | null
    description_en: string | null
  }) {
    const lock = transform({ input }, ({ input }) =>
      restaurantLock(input.restaurant_id),
    )
    acquireLockStep(lock)
    const current = retrieveAuthorizedStaffStep({ staff_id: input.staff_id })
    const scope = transform({ input, current }, ({ input, current }) => ({
      id: input.restaurant_id,
      staff_restaurant_id: current.restaurant.id,
    }))
    assertOwnRestaurantStep(scope)
    const changed = changeRestaurantDescriptionStep({
      restaurant_id: input.restaurant_id,
      description_da: input.description_da,
      description_en: input.description_en,
    })
    const history = transform(
      { input, changed },
      ({ input, changed }): { entries: HistoryEntryInput[] } => ({
        entries: changed.changed
          ? [
              {
                restaurant_id: input.restaurant_id,
                kind: "description_changed",
                actor: { type: "restaurant_staff", id: input.staff_id },
              },
            ]
          : [],
      }),
    )
    when({ history }, ({ history }) => history.entries.length > 0).then(() => {
      recordRestaurantHistoryEntriesStep(history)
    })
    releaseLockStep(lock)
    return new WorkflowResponse(
      transform({ changed }, ({ changed }) => ({
        description_da: changed.description_da,
        description_en: changed.description_en,
      })),
    )
  },
)
