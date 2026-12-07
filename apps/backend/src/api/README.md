# Custom API Routes

## Claiming and initial assignment (#157)

`POST /partner/delivery-agent/available/{order_id}/claim` requires an
authorized `delivery_agent` bearer and accepts only `{ request_id }`, a retry
identity of 1-100 characters `A-Z a-z 0-9 . _ : -` that the client keeps for
one intended claim. The agent is the authenticated actor. Success returns the
current-delivery projection below. A repeat by the responsible agent, with
the same or a new `request_id`, returns the original assignment unchanged
while the Order is active. A `request_id` belongs to the actor, agent and
delivery it was first used for; any other reuse is `assignment_request_reused`.
Refusals: `400` with `delivery_not_released` (before the Release time), `delivery_not_active`, `claim_deadline_passed` (at or
after the Release time plus thirty minutes) or `delivery_outside_approved_areas`
(both postal codes are checked against the current approved set); `409` with
`delivery_already_assigned`, `delivery_agent_has_active_delivery` or
`assignment_request_reused`; `404` `delivery_not_found`; `403` for revoked
access; `401` without an agent bearer. Refusals carry no Customer or agent
details. Preparation state does not gate claiming.

A claim or operator assignment refused with `claim_deadline_passed` on work
that is still unassigned also cancels the Order at once, under the same Order
guard (#162): `cancellation_category: unassigned_timeout` by `system`, the
Customer's full-refund obligation and, when preparation had started, one
MTOGO-funded prepared-food credit. The outcome therefore never waits for the
recovery sweep, which does the same for work nobody tried to claim. A claim
that wins strictly before the deadline prevents the cancellation; a claim that
loses the race is refused with `delivery_not_active`.

`GET /partner/delivery-agent/current` returns `{ delivery, server_time }`,
where `delivery` is `null` or the agent's one active delivery: intended
delivery and Order IDs, reference, Restaurant, pickup address, preparation
state, acceptance and assignment times, nullable `requested_delivery_at`, `assignment_source`
(`agent_claim` or `operator_assignment`) and `customer` (name, phone,
`address_1`, `address_2`, postal code, city) from the Order's purchased
shipping address, plus `picked_up_at` (null before pickup), `arrived_at`
(null before the explicit arrival, #164), `contact_attempts`
(`[{ attempted_at }]`, oldest first, #164), `attention`
(`null`, or `{ type, due_at }` while operator attention for unconfirmed pickup,
`assigned_without_pickup`, unconfirmed handover, `in_transit_without_delivery`
(#163), or no handover ten minutes after arrival, `arrived_without_handover`
(#164, shown first), is raised and outstanding; it changes nothing the agent
may do) and `allowed_actions`: `["confirm_pickup"]` while the food is ready and
not yet collected, `["record_arrival", "confirm_handover"]` once collected
(#161), `["record_contact_attempt", "confirm_handover"]` once arrived (#164),
otherwise `[]`. After
handover, cancellation or failure the delivery is no longer current and
`delivery` is `null`. Checkout records no separate delivery
instructions, so none are returned. Responsibility, not the current areas, grants this read;
revoked agents receive `403`.

## Problem report (#200)

### POST /partner/deliveries/{order_id}/problem-report

An authorized Delivery agent bearer may report a problem only on their own
assigned or picked-up, active Delivery. Body: `{ "category":
"restaurant_unavailable" | "food_missing_or_wrong" | "address_not_found" |
"other", "note"?: string }`. The note is limited to 280 characters and cleaned
of control characters; empty becomes `null`. Unknown fields and categories are
rejected. A new report returns `201` with `{ status: "reported", report: {
id, order_id, category, note, reported_by, reported_at } }`. A repeat returns
`200` with `status: "already_reported"` and the unchanged first report.
Another agent or a revoked agent receives `403`; an unknown Delivery receives
`404`; an inactive Delivery receives `400`. Reporting only raises attention;
it does not update the Delivery or Order. The note is never logged.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field      | Type   | Required | Rules                                              |
| ---------- | ------ | -------- | -------------------------------------------------- |
| `category` | string | yes      | One of the four categories above                   |
| `note`     | string | no       | At most 280 characters; control characters removed |

```json
{ "category": "food_missing_or_wrong", "note": "One meal is missing" }
```

| Status | When                                                       |
| ------ | ---------------------------------------------------------- |
| `200`  | `already_reported`, with the first report                  |
| `201`  | New report stored and raised                               |
| `400`  | Invalid body or Delivery not assigned, picked up or active |
| `401`  | Missing or invalid agent bearer                            |
| `403`  | Another agent or revoked access                            |
| `404`  | No Delivery for the Order                                  |

`GET /admin/deliveries/attention` also returns `agent_reported_problem` items
with `category`, `note` and `reported_by: { id, name }`. `raised_at` gives the
report's age. The item leaves the list when the Order ends.

## Pickup (#160)

### POST /partner/deliveries/{order_id}/pickup

Records that the responsible agent collected the food. The time, agent and
location come from the server. Allowed only for the agent responsible for an
active delivery whose Order the Restaurant has recorded `ready` (#146). A
repeat, with the same or a new `request_id`, returns the original
`picked_up_at` while the Order is active.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field        | Type   | Required | Rules                                                                                 |
| ------------ | ------ | -------- | ------------------------------------------------------------------------------------- |
| `request_id` | string | yes      | 1-100 characters `A-Z a-z 0-9 . _ : -`; one per intended pickup, kept for its retries |

```json
{ "request_id": "3f0c9d4e-6a51-4f43-9a0b-2c8e5a7d1b90" }
```

**Success:** `200` with the current-delivery projection
`{ "delivery": { ..., "picked_up_at": "...", "allowed_actions": [] }, "server_time": "..." }`

| Status | When                                                                              |
| ------ | --------------------------------------------------------------------------------- |
| `400`  | `food_not_ready`; `delivery_not_responsible` (another agent's or unassigned work) |
| `400`  | `delivery_not_active` (cancelled Order or ended responsibility, even on a repeat) |
| `400`  | Invalid body or unknown fields                                                    |
| `401`  | No `delivery_agent` bearer                                                        |
| `403`  | `delivery_agent_access_revoked`                                                   |
| `404`  | `delivery_not_found` (no accepted delivery for the Order)                         |
| `409`  | `pickup_request_reused` (`request_id` first used for another delivery or agent)   |
| `409`  | `delivery_changed` (the delivery changed between the guarded read and the write)  |

After the answer, a recorded pickup also creates and ships one native Order
fulfillment of every item through Medusa's `createOrderFulfillmentWorkflow` and
`createOrderShipmentWorkflow`, at the stock location linked to the Order's
Restaurant. The request emits `delivery.native_fulfillment_owed` and the
`settle-native-fulfillment` subscriber does this work, so the agent does not
wait for it (#285). The Order's `fulfillment_status` becomes `shipped`, not
`delivered`, shortly after the answer. A missing link or another failure never
fails the request: the delivery module keeps the obligation and the
`recover-delivery-fulfillments` job finishes it within a minute, from that same
Restaurant location. An existing fulfillment keeps its original location.

The pickup time is then recorded on the Order's kitchen record (#254), so the
Restaurant's `/partner/orders` reads show `delivery.picked_up_at`; a failure
there never fails the request, and the `recover-order-delivery-pickups` job
finishes it.

## Arrival and contact attempts (#164)

### POST /partner/deliveries/{order_id}/arrive

Records that the responsible agent reached the destination. The time and
agent come from the server; no coordinate is accepted, and no location ever
records arrival. Allowed only for the agent responsible for an active delivery
with a recorded pickup. A repeat, with the same or a new `request_id`, returns
the original `arrived_at`. Arrival starts the unreachable-Customer clock: the
same commit stores `arrived_without_handover` attention due at arrival plus
ten minutes. It is never handover, and handover never requires it.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field        | Type   | Required | Rules                                                                                  |
| ------------ | ------ | -------- | -------------------------------------------------------------------------------------- |
| `request_id` | string | yes      | 1-100 characters `A-Z a-z 0-9 . _ : -`; one per intended arrival, kept for its retries |

**Success:** `200` with the current-delivery projection
`{ "delivery": { ..., "arrived_at": "...", "allowed_actions": ["record_contact_attempt", "confirm_handover"] }, "server_time": "..." }`

| Status | When                                                                              |
| ------ | --------------------------------------------------------------------------------- |
| `400`  | `pickup_not_recorded`; `delivery_not_responsible` (another agent's or unassigned) |
| `400`  | `delivery_not_active` (cancelled, failed or ended work, even on a repeat)         |
| `400`  | Invalid body or unknown fields (a time, coordinate or agent)                      |
| `401`  | No `delivery_agent` bearer                                                        |
| `403`  | `delivery_agent_access_revoked`                                                   |
| `404`  | `delivery_not_found` (no accepted delivery for the Order)                         |
| `409`  | `arrival_request_reused` (`request_id` first used for another delivery or agent)  |
| `409`  | `delivery_changed` (the delivery changed between the guarded read and the write)  |

### POST /partner/deliveries/{order_id}/contact-attempts

Records one attempt by the responsible agent to reach the Customer after
arrival, with the server's time. An attempt has no outcome: it never says the
Customer was reached, and opening the phone's dialer records nothing. Each new
`request_id` is a new attempt; repeating one returns the view without adding
another. At most 20 attempts are kept per delivery.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field        | Type   | Required | Rules                                                                         |
| ------------ | ------ | -------- | ----------------------------------------------------------------------------- |
| `request_id` | string | yes      | 1-100 characters `A-Z a-z 0-9 . _ : -`; one per attempt, kept for its retries |

**Success:** `200` with the current-delivery projection, its
`contact_attempts` including this one.

| Status | When                                                                                     |
| ------ | ---------------------------------------------------------------------------------------- |
| `400`  | `arrival_not_recorded`; `delivery_not_responsible`; `contact_attempt_limit_reached`      |
| `400`  | `delivery_not_active` (cancelled, failed or ended work, even on a repeat)                |
| `400`  | Invalid body or unknown fields (a time or an outcome)                                    |
| `401`  | No `delivery_agent` bearer                                                               |
| `403`  | `delivery_agent_access_revoked`                                                          |
| `404`  | `delivery_not_found` (no accepted delivery for the Order)                                |
| `409`  | `contact_attempt_request_reused` (`request_id` first used for another delivery or agent) |

## Delivery location (#166)

### POST /partner/deliveries/{order_id}/location

Replaces the latest position of the agent's collected, active delivery with
one sample from the phone. Only the agent responsible for a delivery with a
recorded pickup and no terminal outcome may share; the agent and the receipt
time come from the server. Only the latest sample is kept, never a route,
and the delivery's terminal outcome deletes it in the same commit. Location
never records pickup, arrival or handover, and no delivery action needs it.

Freshness is the observation's, not the receipt's: `observed_at` more than 5
seconds in the server's future is refused, a slightly fast clock is capped at
the receipt time, an observation older than ten minutes is refused, and a
sample must be newer than the one kept, so a delayed or replayed upload never
looks current. A newer sample within 5 seconds of the last stored one is
coalesced: `200` with `accepted: false` and the kept observation. The
coordinate is never echoed, logged or put in a refusal.

**Actor:** authorized Delivery agent (`delivery_agent` bearer). Body at most 1 KB.

| Field         | Type           | Required | Rules                                                 |
| ------------- | -------------- | -------- | ----------------------------------------------------- |
| `latitude`    | number         | yes      | -90 to 90                                             |
| `longitude`   | number         | yes      | -180 to 180                                           |
| `accuracy_m`  | number or null | no       | 0 to 100,000; the phone's accuracy radius in meters   |
| `observed_at` | string         | yes      | ISO 8601 time with offset, when the phone measured it |

**Success:** `200`
`{ "location": { "accepted": true, "observed_at": "...", "received_at": "..." }, "server_time": "..." }`

| Status | When                                                                                     |
| ------ | ---------------------------------------------------------------------------------------- |
| `400`  | `pickup_not_recorded`                                                                    |
| `400`  | `delivery_not_active` (delivered, cancelled, failed or ended work)                       |
| `400`  | `location_observed_in_future`; `location_observation_too_old`                            |
| `400`  | `location_invalid`: invalid body or unknown fields (heading, agent, a batch), not echoed |
| `401`  | No `delivery_agent` bearer                                                               |
| `403`  | `delivery_agent_access_revoked`                                                          |
| `404`  | `delivery_not_found`: no accepted delivery, or another agent's or unassigned work, alike |
| `409`  | `location_out_of_order` (not newer than the kept observation)                            |
| `413`  | `location_too_large`                                                                     |

## Handover and completed history (#161)

### POST /partner/deliveries/{order_id}/deliver

Records that the responsible agent handed the food over to the Customer or
their designated recipient, ends the delivery as `delivered` and frees the
agent for new work. Allowed only for the agent responsible for an active
delivery with a recorded pickup. The time and agent come from the server; no
arrival, coordinate, photo, signature or code is accepted or required. A
repeat, with the same or a new `request_id`, returns the original entry.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field        | Type   | Required | Rules                                                                                   |
| ------------ | ------ | -------- | --------------------------------------------------------------------------------------- |
| `request_id` | string | yes      | 1-100 characters `A-Z a-z 0-9 . _ : -`; one per intended handover, kept for its retries |

**Success:** `200` with the completed entry
`{ "delivery": { ..., "outcome": "delivered", "ended_at": "..." }, "server_time": "..." }`
(fields as in the history below).

| Status | When                                                                              |
| ------ | --------------------------------------------------------------------------------- |
| `400`  | `pickup_not_recorded`; `delivery_not_responsible` (another agent's or unassigned) |
| `400`  | `delivery_not_active` (cancelled, failed or ended Order)                          |
| `400`  | Invalid body or unknown fields                                                    |
| `401`  | No `delivery_agent` bearer                                                        |
| `403`  | `delivery_agent_access_revoked`                                                   |
| `404`  | `delivery_not_found` (no accepted delivery for the Order)                         |
| `409`  | `handover_request_reused` (`request_id` first used for another delivery or agent) |
| `409`  | `delivery_changed` (the delivery changed between the guarded read and the write)  |

After the answer, a handover also marks the native fulfillment delivered
through `markOrderFulfillmentAsDeliveredWorkflow`, from the same
`delivery.native_fulfillment_owed` event as the pickup (#285); the Order's
`fulfillment_status` becomes `delivered`. A failure there never fails the
request; the `recover-delivery-fulfillments` job finishes it. The handover is then
recorded on the Order's kitchen record (#204), so it moves from the
Restaurant's `active` view to `history`; a failure there never fails the
request either, and the `recover-order-delivery-outcomes` job finishes it.

### GET /partner/delivery-agent/history

`?limit=20&offset=0` (limit 1-50, offset nonnegative) returns
`{ deliveries, has_more, limit, offset, server_time }`: the caller's own ended
deliveries, newest end first. Each entry has `id`, `order_id`,
`order_reference`, `restaurant_name`, `pickup_address`, `accepted_at`,
`assigned_at`, `assignment_source`, `picked_up_at` (null when never
recorded), `ended_at` and `outcome` (`delivered`, `cancelled` or `failed`). No
Customer name, phone, address or instructions. `GET
/partner/delivery-agent/history/{order_id}` returns `{ delivery, server_time }`
for one of them; another agent's, still active or unknown work is a generic
`404`. Both require an authorized agent: `401` without the bearer, `403` when
revoked.

`GET /admin/deliveries/unclaimed?limit=20&offset=0` (limit 1-50) returns
`{ deliveries, has_more, limit, offset, server_time }` with the same safe
fields as the agents' list plus `pickup_postal_code` and
`eligible_agents: [{ id, name }]`: authorized agents approved for both codes
with no active delivery. `POST /admin/deliveries/{order_id}/assign` accepts
`{ agent_id, request_id }` and runs the same guarded capability for the
selected agent, recording the operator as `assigned_by`. It returns
`{ assignment: { order_id, agent: { id, name }, assigned_at, assigned_by,
source } }` with the claim's refusal codes; a revoked or pending agent is
`400` `delivery_agent_not_authorized`, an unknown agent `404`. There is no
release, replacement or reassignment route.

`GET /admin/deliveries/attention?limit=20&offset=0` (limit 1-50, offset
at most 500, #158, #163, #164)
returns `{ attention, has_more, limit, offset, server_time }`: raised,
unresolved operator attention on active Orders, oldest `due_at` first. Each
item has `id`, `type` (`unassigned`, `access_revoked`,
`assigned_without_pickup` at acceptance plus thirty minutes without pickup, or
`in_transit_without_delivery` at pickup plus thirty minutes without delivery,
or `arrived_without_handover` at the explicit arrival plus ten minutes without
handover: an unreachable Customer that requires operator escalation),
`order_id`, `order_reference`, `restaurant_name`, `pickup_postal_code`,
`destination_postal_code`, `preparation_status`, the real `accepted_at`,
`picked_up_at` and `arrived_at` (or `null`), `contact_attempts`
(`{ count, last_attempted_at }`), the effective deadline `due_at`,
the processing time `raised_at`, `claim_deadline` and `assignment` (`null`, or
`{ agent: { id, name, agent_access: "authorized" | "revoked" }, assigned_at,
source }`). It omits Customer details and
only reads: attention never cancels, releases or assigns work.

## Distances (#191)

The available list, the detail route and the current delivery include
`trip_distance_km`: the cycling route from pickup to the Customer, measured
once at acceptance, to one decimal, or `null` when unavailable. No projection
contains coordinates.

### POST /partner/delivery-agent/pickup-distances

Returns route distances from the agent's position to the pickups of the
listed deliveries that are in the agent's view: their current delivery and
work available to them now. Other IDs are left out without saying why. The
position is used for one openrouteservice call and is never stored, logged or
linked to the agent record. The body is limited to 2 KB.

**Actor:** authorized Delivery agent (`delivery_agent` bearer)

| Field       | Type     | Required | Rules                                   |
| ----------- | -------- | -------- | --------------------------------------- |
| `latitude`  | number   | yes      | −90 to 90                               |
| `longitude` | number   | yes      | −180 to 180                             |
| `order_ids` | string[] | yes      | 1 to 25 Order IDs of 1 to 64 characters |

No other field is accepted.

```json
{
  "latitude": 55.6812,
  "longitude": 12.5712,
  "order_ids": ["order_01JQ8ZK3W7", "order_01JQ8ZM5R2"]
}
```

**Success:** `200` with
`{ "distances": [{ "order_id": "order_01JQ8ZK3W7", "distance_km": 0.8 }] }`,
in the order asked. `distance_km` is `null` without a provider key, on a
provider error, timeout or over-quota answer, and for work without pickup
coordinates.

| Status | When                                                                             |
| ------ | -------------------------------------------------------------------------------- |
| `400`  | `position_invalid`: a field is missing, out of range, of the wrong type or extra |
| `401`  | No `delivery_agent` bearer                                                       |
| `403`  | `delivery_agent_access_revoked`                                                  |
| `413`  | `position_too_large`: the body is over 2 KB                                      |

Refusals never repeat the submitted values.

## Available deliveries (#156)

`GET /partner/delivery-agent/available?limit=20&offset=0&postal_codes=2200`
requires an authorized `delivery_agent` bearer. It returns `{ deliveries,
has_more, limit, offset, server_time }`. Each entry contains the intended delivery
ID, Order ID/reference, Restaurant name, pickup address, destination postal
code, preparation state, acceptance time, nullable `requested_delivery_at` and
claim deadline. Work appears from its Release time and is sorted by that time. The optional
postal-code filter only narrows the agent's approved areas. Limits are 1–50;
offset is nonnegative. Malformed parameters return 400. Missing/wrong actor
tokens receive 401; revoked agents receive 403. Expired, unassigned and
ineligible Orders are excluded before pagination. `GET
/partner/delivery-agent/available/{order_id}` returns `{ delivery,
server_time }` with the same safe fields or a generic 404. Customer name,
full address, phone and instructions never appear in either projection.

## Delivery agent access and approved areas (#155)

Admin routes require an operator session or bearer. `GET /admin/delivery-agents`
returns `{ agents, count, limit, offset }`, with bounded `limit` and `offset`.
Each agent carries its approved `areas` (`{ postal_code, name }` in code order),
read for the whole page at once, so the list needs no request per row (#253).
`POST /admin/delivery-agents` accepts `{ name, email }` and sends a 24-hour
invitation to the private mailbox or configured email provider.
`POST /admin/delivery-agents/:id/revoke` revokes an invitation or access while
retaining the agent identity and returns `{ agent: { id } }` (a repeat changes
nothing; an unknown agent is `404`). From the next call the agent's reads,
claims and pickups are `403 delivery_agent_access_revoked`. An active delivery
stays assigned and keeps the agent's capacity, and an already raised
`access_revoked` attention (#159) appears in the attention list until the Order
ends. `GET /admin/delivery-agents/:id/areas` returns
`{ agent_id, authorization_revision, postal_codes, areas }`, where `areas` is
`[{ postal_code, name }]` with the register's town name (`null` when the register
no longer names the code); `POST` replaces the
complete set with `{ postal_codes: string[] }`. Invalid or unregistered Danish
codes return `400`. An empty list is permitted and grants no operating area.

`POST /partner/delivery-agent-invitations/open` accepts `{ token }` and returns
the pending invited identity; `POST /partner/delivery-agent-invitations/accept`
requires a delivery-agent registration bearer and the same body. Expired,
revoked, consumed and invalid invitations receive `400 invitation_invalid`.
The token is sent in the body so it is not included in backend request paths.
Registration at `/auth/delivery_agent/delivery-agent-emailpass/register` also
requires `invitation_token` matching the invited email. `GET
/partner/delivery-agent/me` requires a delivery-agent bearer and checks durable
authorization on every request; revoked or missing agents receive `403`. Other
actor types cannot use the route. The partner website holds the bearer in its
httpOnly cookie and does not send it to browser JavaScript.

## Customer profile edits (#88)

### POST /store/customers/me

An authenticated Customer may update `first_name`, `last_name`, `phone` and
`metadata.preferred_language`. The endpoint updates only the Customer selected
by the authenticated actor; an `id` in the request body is rejected. Name edits
must include both nonblank names, each letters of any script with spaces,
hyphens, apostrophes and periods, 2 to 100 characters; `company_name` is at
most 100 characters without control characters or `<` `>`. `POST
/store/customers` applies the same name and company rules. A supplied phone must be an international,
country-code-prefixed number in display format; omission is allowed for partial
metadata updates. Existing Orders keep their confirmed contact details.

Successful edits return `200` with the updated `customer`. Invalid input returns
`400` with `code` and `message` set to one of
`customer_name_required`, `customer_name_invalid`, `customer_phone_invalid` or
`customer_profile_input_invalid`.

The address book (`POST /store/customers/me/addresses` and
`/addresses/:address_id`) checks the Danish address format and then the same
address rule as a cart (below), refusing with the `customer_address_*` code in
the `400` message.

## Customer cart ownership (#87)

### `/store/carts/:id*`

Cart reads and mutations keep anonymous carts public but require the signed-in
Customer to own a Customer-owned cart. Submission additionally requires a
signed-in, verified Customer to own the cart; anonymous carts cannot be
submitted. An expired session and a different Customer receive `401
cart_customer_access_denied`; the cart ID is not disclosed. The ownership check
runs before the built-in Medusa cart route, so it applies consistently to
nested cart actions, including `complete`.

## One Restaurant basket (#131)

### POST /store/carts/:id/line-items and POST /store/carts/:id/complete

The `validate` hooks of `addToCartWorkflow` and `completeCartWorkflow` enforce
the basket rules for every Store API caller. Adding a line returns `400
basket_other_restaurant` (with `current_restaurant_id` and
`requested_restaurant_id`) or `400 basket_not_a_dish`. Completion returns `400
basket_review_required` with `restaurant_id` and `issues` when the basket no
longer matches the current menu, the Restaurant cannot take the Order, or the
amount is not the plain DKK menu total.

When the review passes, completion freezes the purchased kitchen facts under
the cart lock (#141): for each dish, its Danish and English names, allergen
declaration and food labels at the revision the Customer reviewed. Placement,
including a retried or delayed one, copies them onto the Order and never
rereads the menu. See `GET /partner/orders`.

### POST /store/carts and POST /store/carts/:id: the address rule

The `validate` hooks of `createCartWorkflow` and `updateCartWorkflow` check
every field of a `shipping_address` or `billing_address` the request sends
(`workflows/carts/address-rules.ts`), before anything is saved. Names and city
are letters of any script with spaces, hyphens, apostrophes and periods, up to
100 characters and at least 2. The street name needs at least 2 letters
(in the address book) and the street is at most 150 characters,
apartment, company and region at most 100, and none of them may hold control
characters or `<` `>`. A postcode is four digits and a phone an international
number. The first problem returns `400` with `code` set to
`customer_address_name_invalid`, `customer_address_street_required`,
`customer_address_details_invalid`, `customer_address_postal_code_invalid`,
`customer_address_city_invalid` or `customer_address_phone_invalid`, and
`field` naming the field. Absent or empty fields are not checked: completeness
is checked at placement. The storefront applies the same limits first
(`@dtc/i18n` `findCustomerAddressProblem`); screens still escape all output.

### POST /store/carts/:id (the address step, #272)

The `validate` hook of `updateCartWorkflow` checks a shipping postcode in the
update against the delivery area of the basket's Restaurant, in the same
request. An unserved postcode returns `400 basket_destination_not_served` with
`postal_code` and `restaurant_id`, and the cart keeps its previous address. An
empty basket is not checked. The hook reads only the delivery area: a closed or
inactive Restaurant is still refused at completion with
`basket_review_required`.

### POST /store/carts/:id/checkout-address (#285)

The checkout's address step in one call: saves the address and the included
delivery method, so the storefront no longer updates the cart, lists the
shipping options and sets the method in three requests.

**Actor:** the signed-in Customer who owns the cart (`401` otherwise)

The body takes the cart update fields the address form saves, validated as
`POST /store/carts/:id` validates them: `email`, `shipping_address`,
`billing_address`, `locale` and `metadata` (with the reviewed checkout).
`setCheckoutAddressWorkflow` runs `updateCartWorkflow`, with the address rule
and the served-postcode check above, then adds "MTOGO delivery included"
through `addShippingMethodToCartWorkflow`.

**Success:** `200` with `{ "delivery_included": true }`, or `false` when the
included delivery option is not set up (the address is then saved alone).

| Status | When                                                                                  |
| ------ | ------------------------------------------------------------------------------------- |
| `400`  | `basket_destination_not_served` with `postal_code` and `restaurant_id`; nothing saved |
| `400`  | An address rule refusal, invalid body or unknown fields                               |
| `401`  | No Customer session, or another Customer's cart                                       |

A failure adding the delivery method undoes the address, so the step is redone
as a whole.

### GET /store/carts/:id/basket-review

Runs the same review read-only for the signed-in Customer who owns the cart
(`401` otherwise) and returns `{ restaurant_id, issues }`. An empty or
completed cart returns `{ restaurant_id: null, issues: [] }`. Each issue is
one of:

| Code                              | Fields                                                                                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dish_changed`                    | `variant_id` and the current `revision` and `price`                                                                                                                                                       |
| `dish_unavailable`                | `variant_id`                                                                                                                                                                                              |
| `dish_sold_out`                   | `variant_id`                                                                                                                                                                                              |
| `restaurant_not_receiving_orders` | `reason`, such as `restaurant_closed`                                                                                                                                                                     |
| `amount_not_allowed`              | `reason`: `currency_not_dkk`, `adjustment_not_allowed`, `delivery_charge_not_allowed`, `payment_amount_mismatch`, `payment_session_missing`, `payment_session_unusable` or `payment_provider_not_allowed` |

## Paid Restaurant Orders (#132)

`POST /store/carts/:id/complete` requires an authenticated, verified Customer,
their own cart, and the checkout review. The core Medusa completion workflow
checks the current Restaurant basket under the cart lock. The payment collection
and its single `pp_system_default` session must both equal the current DKK cart
total; a stale or missing session returns `400 basket_review_required` with an
`amount_not_allowed` issue and no charge. Before completion, a payment
collection whose amount or currency no longer matches the cart is refreshed
through Medusa's workflow and given a new `pp_system_default` session; the
amount is then verified again under the cart lock. Without any payment
collection the Customer must start payment first.

On successful core authorization, the Store completion route captures the mock
payment, links exactly one Restaurant to the Order, and records the Order's
paid placement in the Order Operations module (#140): one record with the paid
placement time, the acceptance deadline (placement plus five minutes) and the
Restaurant that owns it. Its response is `{ type: "order", order }` only after
those steps finish, with `order_operation.placed_at` and
`order_operation.acceptance_deadline`. The Order retains the cart's
`mtogo_checkout_review` metadata, including destination, contact and Order
language. A repeated completion returns the same Order ID, placement time and
deadline without capturing again, even if the Restaurant later closes. If
post-completion work fails, the Order without a placement record remains
hidden from Customer and operator list and direct reads; retrying the same
cart resumes capture, linking or recording. Order list rows carry
`order_operation.state`, so Order history can label an awaiting Order. Placement failures use
`order_not_found`, `order_placement_incomplete` (no single Restaurant or
payment) and `order_restaurant_mismatch` (a different Restaurant is already
linked), all returned as the error `code`.

Orders placed before #140 carry `metadata.mtogo_order_state =
awaiting_restaurant_acceptance` instead and stay placed. New placements no
longer write that marker.

The Order-to-Restaurant link table is created by `db:migrate` (it runs
`db:sync-links`); no separate step is needed.

`GET /store/orders` and `GET /store/orders/:id` keep the existing Customer
ownership protection and suppress provisional Restaurant Orders until their
paid placement is recorded. Placement is an immutable fact, so an Order stays
visible whatever its later operational state (accepted, cancelled and so on). Admin list and detail reads apply the same visibility rule.
Orders without a checkout review, and older Orders carrying the legacy
`mtogo_order_state` placement marker, are always visible.

Both list reads exclude provisional rows in the list query itself (#154): an
Order is listed when it has no checkout review, the legacy marker, or the
`mtogo_paid_placement` copy of its placement record id in `metadata`. So
`count` is the number of visible Orders on every page, `limit` pages stay full
except the last, and the requested `order` is kept. For example, a Customer
with two paid Orders and one provisional Order gets `count: 2` from
`GET /store/orders?limit=1&offset=0`, and `offset=2` returns no Orders.
The built-in Admin Orders export returns `400 order_export_unavailable`
because it cannot apply the provisional-row filter; a filtered export can
restore that capability.

The list reads and `GET /store/orders/:id` read with `query.graph` directly
instead of running Medusa's `getOrdersListWorkflow` and `getOrderDetailWorkflow`
(`src/workflows/orders/list-visible-orders.ts` and `order-read.ts`). They read
the same extra fields and add the same `payment_status` and
`fulfillment_status`, so responses are unchanged; skipping a workflow run per
read lowered Order history's p50 by about 17% and p95 by about 10% under the
twenty-journey gate (ADR-0014), which had failed the ready flow's coverage
shard twice (#173).

`GET /store/orders/:id` returns the Order's `metadata` (the checkout review) only
when the request asks for it with `fields=+metadata`.
Likewise `fields=+restaurant.id` adds `restaurant: { id }`, nothing else of
the Restaurant (#147). The Order page uses it to show each dish's menu photo,
because a line item's `thumbnail` is the Admin-only dish photo route, which a
Customer cannot open.

The zero-cost `MTOGO delivery included` shipping option is created by the
`menu-delivery` migration script and linked to the menu sales channel. It can be
run again without adding another option. The option is internal fulfillment
data; the Customer's delivery charge remains zero.

### GET /store/orders/:id/tracking

The owning Customer's uncached tracking projection returns `order` (the safe
Order ID and recorded checkout `language`), `progress` and `server_time`.
Food milestones and cancellation use the same recorded facts as the progress
endpoint. The refund projection contains only status, amount, currency and
success time. `progress.follow_up.status` is `pending` for an unresolved refund
and otherwise `unknown` until Feedback follow-up is connected. Unknown,
unpublished and other Customers' Orders return the same not-found response.
Authentication is required. When a delivery exists, `progress.delivery.location`
contains the latest permitted measured position, accuracy, observation and receipt
times, `stale_at` and sample `revision`. Its state is `not_started`, `unavailable`,
`fresh`, `stale` or `ended`; coordinates and sample details are null before a
sample and after the delivery ends. A sample is stale from 60 seconds after its
observation. `server_time` is the reference for calculating age. Feedback is not
yet available.

`change_token` (#215) is a 16-character digest of everything in the read except
`server_time`, so two reads of unchanged records have the same token. It
changes when a milestone, the cancellation or refund, the available actions or
the location (a new sample, or `fresh` becoming `stale`) changes. It is an
invalidation aid only: it does not order reads, and a page still keeps the
read with the later `server_time`.

With the `arrival_estimate` Feature flag on (#307,
[Arrival estimates specification](/MTGO/product/arrival-estimates-spec/)),
`progress.arrival_estimate` is the Customer's Arrival estimate, calculated
for this read and never stored:

| Field      | Meaning                                                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `status`   | `estimated`, `late` after the end of the window without recorded arrival, or `unavailable` when the trip has no route duration |
| `earliest` | Start of the window, rounded down to five minutes; null when `unavailable`                                                     |
| `latest`   | End of the window, rounded up, at least ten minutes after `earliest` in elapsed time and on the Copenhagen clock; or null      |
| `basis`    | Where the phase times come from: `restaurant_history` or `platform_defaults` (3, 12 and 10 minutes), see below                 |

The window is the latest recorded of acceptance, preparation start, readiness
and pickup, plus the phases still to come and the trip's `trip_duration_s`.
It moves only when a milestone is recorded. A moved window or a change to `late` changes `change_token`.

`basis` is `restaurant_history` (#308) when at least five of the Restaurant's
as soon as possible Orders were delivered in the 30 days before that
milestone (rounded down to five minutes). The window then starts from each
phase's median and ends from its 80th percentile; a phase that fewer than five
of those Orders recorded keeps its default.

`arrival_estimate` is `null` before acceptance, for a Scheduled Order, after
the agent records arrival, after cancellation and after any delivery outcome.
With the flag off the field is absent and the read and its `change_token` are
as before.

```json
"arrival_estimate": {
  "status": "estimated",
  "earliest": "2026-12-05T17:35:00.000Z",
  "latest": "2026-12-05T17:45:00.000Z",
  "basis": "platform_defaults"
}
```

| Status | Meaning                                                      |
| ------ | ------------------------------------------------------------ |
| `200`  | Customer-owned tracking projection                           |
| `401`  | Authentication is missing or invalid                         |
| `404`  | Order is unknown, unpublished or belongs to another Customer |

### GET /store/orders/:id/tracking/stream

**Actor:** the owning Customer (`customer`, bearer or session). The Customer
tracking feed (#215): a Server-Sent Events stream of invalidation hints for one
Order. A hint carries only the new `change_token` of
`GET /store/orders/:id/tracking`, never a milestone, coordinate, Order detail
or internal note. On a hint, on `ready` and when reconnecting the page rereads
`GET /store/orders/:id/tracking`; the stream is never the record, and a failed
stream changes nothing in fulfilment. The storefront reaches it only through its
same-origin relay `GET /api/orders/:id/tracking/stream`, which adds the bearer
from the httpOnly session cookie, so no token reaches browser JavaScript or a
query string.

Authentication, the current Customer sign-in and ownership are checked before
the stream opens, so a refusal is an ordinary JSON error response with the same
`404` for unknown, unpublished and other Customers' Orders. Once open, the
headers are those of `GET /partner/orders/stream`, plus `X-Accel-Buffering: no`.

| Event       | Data                                                                         | When                                                                                                    |
| ----------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `ready`     | `{ "server_time": "..." }`                                                   | Once, when the feed opens; the page then rereads                                                        |
| `tracking`  | `{ "change_token": "..." }`                                                  | The tracking read's change token differs from the last one announced                                    |
| `heartbeat` | `{ "server_time": "..." }`                                                   | After the first read once open, then after 15 seconds without another event                             |
| `ended`     | `{ "code": "session_expired" \| "sign_in_required" \| "order_unavailable" }` | The token expired, the sign-in was replaced, or the Order is no longer readable; the stream then closes |

Every two seconds the feed rechecks the token's expiry, the Customer's sign-in
(as `requireIsolatedCustomerIdentity`) and ownership, then runs the same
tracking read as `GET /store/orders/:id/tracking` and compares its change token.
The baseline is read before `ready`, so a change after `ready` is never missed,
and a reconnect takes a fresh baseline (its own reread covers what changed in
between). A failed read closes the stream without `ended`, so the page falls
back to checking every ten seconds. Closing the connection stops the reads, and
on `SIGTERM` or `SIGINT` every open feed closes without `ended`, as the partner
feeds do. Request metrics count established streams under one route label (see
`src/observability/README.md`).

```bash
curl -N http://localhost:9000/store/orders/order_01.../tracking/stream \
  -H "Authorization: Bearer <customer token>" \
  -H "x-publishable-api-key: <key>"
```

| Status | When                                                         |
| ------ | ------------------------------------------------------------ |
| `401`  | Authentication is missing, invalid or no longer current      |
| `404`  | Order is unknown, unpublished or belongs to another Customer |

### GET /store/orders/:id/progress

Since #161 `progress.delivery` carries the committed delivery milestones
that the #50 timeline reads. It is `null` before acceptance, otherwise
`{ assigned_at, picked_up_at, delivered_at, ended_at, outcome }`, each `null`
until recorded. `delivered_at` is set only for a confirmed handover; `ended_at`
records the time of any terminal outcome. The agent's
identity is never included.

**Actor:** the owning Customer (`customer`, bearer or session), with the same
ownership and placed-Order checks as `GET /store/orders/:id` (#143). Another
Customer's Order, an unpaid provisional row and an unknown id are all `404`;
signed out is `401`.

```json
{
  "progress": {
    "order_id": "order_01...",
    "state": "cancelled",
    "placed_at": "2026-11-18T12:00:00.000Z",
    "accepted_at": null,
    "preparation_started_at": null,
    "ready_at": null,
    "available_actions": [],
    "cancellation": {
      "category": "restaurant_rejected",
      "cancelled_at": "2026-11-18T12:02:10.000Z",
      "effective_at": "2026-11-18T12:02:10.000Z"
    },
    "refund": {
      "status": "failed",
      "amount_including_vat": 190,
      "currency_code": "dkk",
      "last_attempted_at": "2026-11-18T12:02:10.000Z",
      "succeeded_at": null
    },
    "delivery": null
  },
  "server_time": "2026-11-18T12:03:00.000Z"
}
```

The Customer sees the cancellation's category (`restaurant_rejected`,
`acceptance_timeout`, `customer_cancelled` or `unassigned_timeout`), never
the Restaurant's free-text reason, a staff identity or the Restaurant's food
credit. A `failed` refund is still owed.
`cancellation` and `refund` are `null` while the Order is active.
`cancelled_at` is when the server processed the cancellation and
`effective_at` when it took effect. They differ only for an automatic
cancellation that recovery processed later (#144, #162): `effective_at` is
then the acceptance deadline for an `acceptance_timeout`, or acceptance plus
thirty minutes for an `unassigned_timeout`; neither is ever moved.
`preparation_started_at` and `ready_at` (#146) are the recorded kitchen
milestone times, `null` until recorded, for the Customer's food-progress
timeline; readiness never implies pickup or delivery.
`available_actions` (#145) is what the Customer may do now, decided at the
server's time: `["cancel"]` while the Order awaits acceptance strictly before
its deadline, otherwise `[]` (accepted, cancelled, at or past the deadline, or
a legacy Order without one). Offer Cancel only while it is listed.
`server_time` is when this read was made; the Order timeline (#147) shows it
as when the progress was last confirmed.

### GET /store/orders/:id/delivery

The ordering Customer's delivery projection for #50's live map (#166): the
milestones of `progress.delivery` plus the agent's latest location with its
freshness, read fresh on every request (`Cache-Control: no-store`). It is
`delivery: null` before acceptance. It never contains the agent's identity,
retry identities, internal notes or another Order's data.

**Actor:** the owning Customer (`customer`, bearer or session), with the same
checks as `GET /store/orders/:id/progress`.

```json
{
  "delivery": {
    "assigned_at": "2026-11-22T12:00:00.000Z",
    "picked_up_at": "2026-11-22T12:10:00.000Z",
    "delivered_at": null,
    "outcome": null,
    "location": {
      "state": "fresh",
      "latitude": 55.68123,
      "longitude": 12.57123,
      "accuracy_m": 14,
      "observed_at": "2026-11-22T12:14:50.000Z",
      "received_at": "2026-11-22T12:14:52.000Z",
      "stale_at": "2026-11-22T12:15:50.000Z",
      "revision": 3
    }
  },
  "server_time": "2026-11-22T12:15:00.000Z"
}
```

`location.state` is `not_started` before pickup, `unavailable` in transit
without a sample (permission denied, no position, phone locked), `fresh` or
`stale` with the latest coordinate, and `ended` once the delivery ended; the
coordinate fields are `null` in every state but `fresh` and `stale`. A
sample is `stale` from exactly sixty seconds after `observed_at`
(`stale_at`), whenever it was received. `unavailable` and `stale` describe
positioning only, never delivery progress. Nothing is interpolated.
`revision` counts the samples kept for the delivery, so a consumer can tell a
replaced sample from a repeated read; it is `null` without a coordinate.
The projection is derived from committed rows: the terminal outcome deletes
the coordinate in its own transaction, so every read after it shows `ended`
and no later sample is accepted. No event is pushed yet: #50's stream is to
emit its own invalidation hint from these records, and until then a consumer
polls this read.

| Status | When                                                                 |
| ------ | -------------------------------------------------------------------- |
| `401`  | Signed out                                                           |
| `404`  | Another Customer's Order, an unpaid provisional row or an unknown id |

### POST /store/orders/:id/cancel

**Actor:** the owning Customer (`customer`, bearer or session), with the same
ownership and placed-Order checks as `GET /store/orders/:id/progress` (#145).
Another Customer's Order, an unpaid provisional row and an unknown id are all
`404` without effects; signed out is `401`. The body must be `{}`: actor,
time, outcome and refund amount come from the token and the server, and any
field is `400 invalid_data`.

Under the Order's lock the server re-reads the record and decides with the
same rule as staff rejection and the timeout sweep (`decideCancellation`):

- awaiting and strictly before the deadline: the cancellation is recorded as
  `customer_cancelled` by the Customer;
- at or after the deadline, even before the sweep has run: the Order receives
  the `acceptance_timeout` outcome by `system`, and the request still answers
  `200` with it;
- already cancelled (a double tap, a retried lost response, or a competing
  rejection or timeout): `200` with the recorded outcome and no new effects.

The cancellation and the Order's one full-refund obligation commit together
before the provider is contacted; the refund attempt and native Medusa
cancellation then run through the same settlement as rejection, so a refund
is never duplicated. The response has the same shape as
`GET /store/orders/:id/progress`:

```json
{
  "progress": {
    "order_id": "order_01...",
    "state": "cancelled",
    "available_actions": [],
    "cancellation": {
      "category": "customer_cancelled",
      "cancelled_at": "2026-11-18T12:02:10.000Z",
      "effective_at": "2026-11-18T12:02:10.000Z"
    },
    "refund": {
      "status": "succeeded",
      "amount_including_vat": 190,
      "...": "..."
    }
  },
  "server_time": "2026-11-18T12:02:11.000Z"
}
```

A `failed` refund is still owed (the Order stays cancelled; an operator
retries it with `POST /admin/refunds/{order_id}/retry`, #198). Refusals carry `code` (also as `message`) and the current
`progress`, so the page can show the truth:

| Status | `code`                          | When                                                               |
| ------ | ------------------------------- | ------------------------------------------------------------------ |
| `400`  | `order_not_awaiting_acceptance` | The Restaurant has accepted it; the Customer must contact MTOGO.   |
| `400`  | `acceptance_timing_unavailable` | A legacy Order without a recorded deadline is left to an operator. |
| `409`  | `order_changed`                 | The record changed between read and write (a lost race).           |

## Customer Feedback (#218)

Feedback has no Feature flag since #51 was accepted (#255, ADR-0022). Both
routes require a Customer session, `requireIsolatedCustomerIdentity` and `requireOwnedOrder`, like Order
progress: another Customer's or an unknown Order answers `404`.

### GET /store/orders/:id/feedback

```json
{
  "feedback": {
    "food_rating": 4,
    "experience_rating": 5,
    "agent_rating": 3,
    "submitted_at": "2026-11-24T19:00:00.000Z"
  },
  "can_submit": false,
  "closes_at": null
}
```

`feedback` is `null` until the Customer submits. `can_submit` is true only for a
delivered Order without Feedback whose window is open: the window ends exactly
168 hours after the recorded handover instant (#219), with no time zone
involved. While it is open, `closes_at` is that end as an ISO timestamp, for
example `"2026-12-01T18:30:00.000Z"`; otherwise it is `null`. Recorded Feedback
stays readable after the window, and switching the flag never extends it. The
agent and Restaurant are never returned. The response is never cached.

### POST /store/orders/:id/feedback

Body: `{ "food_rating": 4, "experience_rating": 5, "agent_rating": 3 }`, all
required whole numbers from 1 to 5 and nothing else. The workflow copies the
Delivery's Restaurant, assigned agent and handover time into the Feedback.

| Status | Code                         | When                                                                    |
| ------ | ---------------------------- | ----------------------------------------------------------------------- |
| `201`  |                              | Recorded; the body is the read above                                    |
| `400`  | `feedback_ratings_invalid`   | A rating missing, outside 1 to 5, not a whole number, or an extra field |
| `400`  | `order_not_delivered`        | Before handover, or the Order was cancelled or its delivery failed      |
| `400`  | `feedback_window_closed`     | 168 hours or more after the handover, without earlier Feedback          |
| `404`  |                              | Flag off, unknown Order or another Customer's Order                     |
| `409`  | `feedback_already_submitted` | A repeat or a concurrent loser; `feedback` holds the recorded ratings   |

## Restaurant cuisines (#279)

### POST /partner/restaurants/:id/cuisines

Replaces the Restaurant's cuisines with the whole choice sent, stored once
each in the fixed list's order. An empty list clears it. The Customer homepage
shows the change on its next fetch.

**Actor:** Authorized Restaurant staff of `:id`

| Field      | Type     | Required | Rules                                                                                 |
| ---------- | -------- | -------- | ------------------------------------------------------------------------------------- |
| `cuisines` | string[] | yes      | At most 32 codes from the fixed list in `@dtc/i18n`; repeats count once; may be empty |

```json
{ "cuisines": ["italian", "pizza"] }
```

**Success:** `200` with `{ "cuisines": ["pizza", "italian"] }`

| Status | When                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------- |
| `400`  | A code outside the list (`restaurant_cuisine_unknown`), or a body that is not a list of strings |
| `401`  | No valid staff token, or the staff member's access was revoked                                  |
| `404`  | `:id` is another Restaurant or does not exist (`restaurant_not_found`)                          |

`GET /store/restaurants` and `GET /partner/restaurants/:id` include each
Restaurant's `cuisines` (possibly empty) in the same read, with no extra query.

## Restaurant description (#284)

### POST /partner/restaurants/:id/description

Replaces both of the Restaurant's descriptions, the plain-text sentence
Customers read under its name on the menu. Each is trimmed; `null` or blank
clears it. A change is recorded in the Restaurant's history as
`description_changed` with the staff member as the actor; saving the same texts
records nothing. The menu shows the change on its next fetch.

**Actor:** Authorized Restaurant staff of `:id`

| Field            | Type           | Required | Rules                                                 |
| ---------------- | -------------- | -------- | ----------------------------------------------------- |
| `description_da` | string or null | yes      | At most 160 characters after trimming, no line breaks |
| `description_en` | string or null | yes      | The same; without it, Customers read the Danish text  |

```json
{
  "description_da": "Napolitansk pizza fra stenovnen.",
  "description_en": null
}
```

**Success:** `200` with the stored texts, each a string or `null`.

| Status | When                                                                                                     |
| ------ | -------------------------------------------------------------------------------------------------------- |
| `400`  | Over 160 characters (`restaurant_description_too_long`), a line break (`restaurant_description_invalid`) |
| `400`  | A body without both fields, or a field that is not a string or `null`                                    |
| `401`  | No valid staff token, or the staff member's access was revoked                                           |
| `404`  | `:id` is another Restaurant or does not exist (`restaurant_not_found`)                                   |

`GET /partner/restaurants/:id` returns `description_da` and `description_en`.

## Partner dish availability (#108)

### POST /partner/restaurants/:id/dishes/:dish_id/availability

Authorized staff for `:id` send only `request_id`, the displayed positive
`revision`, and boolean `is_sold_out`. The request changes the manual sold-out
state alone; names, descriptions, prices, Restaurant participation and opening
stay as saved. A successful change returns `200` with the updated `dish` and
increments its revision. Repeating the same request identity and body returns
the saved dish without another history entry. A no-op returns the current dish.

`400 dish_input_invalid` rejects extra or invalid fields. `404 dish_not_found`
or `restaurant_not_found` hides foreign dishes and Restaurants. `409 dish_stale`
includes the current `dish`; `409 dish_retry_conflict` rejects a reused retry
identity with different values. Authentication and revocation are checked on
every request. `503 dish_publication_uncertain` means the write could not be
confirmed; refresh and retry with the same request identity.

The dish row keeps successful availability entries with actor, time, resource
and state. The next Customer menu fetch includes the saved `is_sold_out` and
revision. Sold-out dishes remain visible and count as a published menu, even
when one is the last dish. They cannot be ordered; ordering must revalidate
this menu contract before payment.

## Partner dish editing (#107)

### POST /partner/restaurants/:id/dishes/:dish_id

Changes a published dish's bilingual content, inclusive DKK price, allergen declaration and
halal/chili/garlic declaration. The
Restaurant menu uses the next revision on its next fetch. The product and
variant identities remain stable; historical Order lines are untouched.

**Actor:** authorized Restaurant staff belonging to `:id` (bearer token).

| Field                | Type             | Required | Rules                                                                                                  |
| -------------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------ |
| `request_id`         | string           | yes      | Stable retry identity, 1–100 ASCII letters, digits, `_` or `-`                                         |
| `revision`           | integer          | yes      | Positive revision displayed when the form was opened                                                   |
| `name.da`, `name.en` | string           | yes      | Both nonblank plain-text names, at most 120 characters each                                            |
| `description`        | object or `null` | yes      | `null` removes it; otherwise both `da` and `en` are nonblank plain text, at most 2,000 characters each |
| `price`              | string           | yes      | Positive DKK display amount with at most two decimals, dot or comma separator                          |
| `allergens`          | object           | yes      | `unknown`, or `supplied` with `contains`, `may_contain` and `none_declared`                            |
| `food_labels`        | array            | yes      | Exactly one stable seeded `halal`, `chili` and `garlic` ID, each with state `yes`, `no` or `unknown`   |

```json
{
  "request_id": "edit-2026-11-14-1",
  "revision": 1,
  "name": { "da": "Dagens ret", "en": "Dish of the day" },
  "description": { "da": "Tomat", "en": "Tomato" },
  "price": "105,50",
  "allergens": { "status": "unknown" },
  "food_labels": [
    { "food_label_id": "fl_halal", "state": "unknown" },
    { "food_label_id": "fl_chili", "state": "unknown" },
    { "food_label_id": "fl_garlic", "state": "unknown" }
  ]
}
```

**Success:** `200` with `{ "categories": [ ... ] }`, the current published
menu including dish `revision: 2` and price `amount: 105.5`. Repeating the
same identity and payload returns the saved version.

| Status | Code                                       | When                                                                                      |
| ------ | ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `400`  | `dish_input_invalid`                       | A field fails validation                                                                  |
| `400`  | `dish_allergens_invalid`                   | A catalogue ID, subordinate detail or declaration combination is invalid                  |
| `400`  | `dish_food_labels_invalid`                 | The fixed halal/chili/garlic declaration is incomplete or uses another catalogue ID       |
| `401`  | authentication error                       | No valid staff token                                                                      |
| `403`  | `staff_access_revoked`                     | Access was revoked before this request                                                    |
| `404`  | `restaurant_not_found` or `dish_not_found` | Another Restaurant or no current published dish                                           |
| `409`  | `dish_stale`                               | Revision changed; response includes the latest `dish` for review                          |
| `409`  | `dish_retry_conflict`                      | A saved retry identity has different values                                               |
| `503`  | `dish_publication_uncertain`               | A commit acknowledgement or compensation could not be confirmed; retry with the same body |

`GET /partner/restaurants/:id/dishes` remains the ownership-checked,
`no-store` read used to refresh the menu after a save or conflict. Dish creation
requires the same `allergens` field. For supplied data, each list entry is
`{ "allergen_id": "alg_…", "detail_ids": ["ald_…"] }`, using IDs from
`GET /partner/food-catalogue`. The same allergen cannot appear twice or in both
lists; detail IDs must belong to their selected cereal or nut group. When both
lists are empty, `none_declared` must be `true`; otherwise it must be `false`.
Unknown accepts no lists. The complete declaration is saved with the guarded
dish revision and successful-change record. Food labels use the fixed seeded IDs from
`GET /partner/food-catalogue`; they are separate from allergens, and halal is not a
certification claim.

An API Route is a REST API endpoint.

An API Route is created in a TypeScript or JavaScript file under the `/src/api` directory of your Medusa application. The file’s name must be `route.ts` or `route.js`.

> Learn more about API Routes in [this documentation](https://docs.medusajs.com/learn/fundamentals/api-routes)

For example, to create a `GET` API Route at `/store/hello-world`, create the file `src/api/store/hello-world/route.ts` with the following content:

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json({
    message: "Hello world!",
  })
}
```

## Operator refunds (#198)

**Actor:** MTOGO operator (admin user, session or bearer). Restaurant staff,
Delivery agents and signed-out callers get `401` from Medusa's `/admin`
authentication, without effects.

### GET /admin/refunds

Lists Orders whose full refund is still owed, for the Admin Refunds page.

| Query    | Type   | Required | Rules                                                                         |
| -------- | ------ | -------- | ----------------------------------------------------------------------------- |
| `status` | string | no       | Comma-separated `failed` and/or `pending`; default both. Anything else `400`. |
| `limit`  | number | no       | 1-50, default 20                                                              |
| `offset` | number | no       | 0 or more, default 0                                                          |

Failed refunds come first, then pending ones; within each, the longest owed
(`owed_since`, the cancellation's commit) first. A succeeded refund is never
listed. `count` is the total matching the filter.

```json
{
  "refunds": [
    {
      "order_id": "order_01...",
      "order_reference": 42,
      "restaurant": { "id": "rest_01...", "name": "Pizzeria Nørrebro" },
      "amount": 190,
      "currency_code": "dkk",
      "refund_percentage": null,
      "paid_amount": null,
      "status": "failed",
      "failure_code": "refund_provider_failed",
      "attempt_count": 1,
      "last_attempted_at": "2026-11-23T10:02:11.000Z",
      "owed_since": "2026-11-23T10:02:10.000Z",
      "cancellation": {
        "category": "restaurant_rejected",
        "cancelled_at": "2026-11-23T10:02:10.000Z",
        "actor": {
          "type": "restaurant_staff",
          "id": "rstf_01...",
          "name": "Mette Jensen"
        },
        "reason": "Oven broke down"
      },
      "attempts": [
        {
          "id": "refat_01...",
          "attempted_at": "2026-11-23T10:02:11.000Z",
          "outcome": "failed",
          "failure_code": "refund_provider_failed",
          "actor": {
            "type": "restaurant_staff",
            "id": "rstf_01...",
            "name": "Mette Jensen"
          }
        }
      ],
      "available_actions": ["retry"]
    }
  ],
  "count": 1,
  "limit": 20,
  "offset": 0
}
```

`amount` is what the refund owes, incl. VAT. For a Partial refund (#293),
`refund_percentage` is the share and `paid_amount` what the Customer paid
(#312): everything captured, recorded at cancellation, so an earlier refund
outside MTOGO's flows can make it more than the refund and the retained
amount together. Both are `null` for a Full refund.

`failure_code` is a safe class (`refund_provider_failed`, `refund_rejected`,
`refund_unverified`, `refund_exceeds_remaining`, `refund_in_progress`), never
provider text. `attempts` is the history, oldest first. An actor is
`{ type, id, name }`: `type` is `system` (name `System`), `user` (the
operator's first and last name, else email), `restaurant_staff` (the staff
name) or `customer` (name `null`). `available_actions` lists `retry` only for
a failed refund.

### POST /admin/refunds/{order_id}/retry

Retries a failed full refund once. The body must be `{}`: the amount and
idempotency key are the stored ones, and the operator comes from the session.

Under the Order's settlement lock, which every refund attempt holds, the
server re-reads the refund. A failed one is set back to `pending` and goes
through the same attempt as every other refund: a refund the provider already
made under the key (a lost response) is recorded as succeeded without
contacting it, and money refunded another way since cancellation is never
sent on top (`failed`, `refund_exceeds_remaining`). The attempt is recorded
with the operator as its actor and one `refund.attempted` log record.

`200` returns `{ refund }` in the list's item shape, with the outcome:
`succeeded`, `failed` with its `failure_code` (still listed), or `pending`
while the provider is still processing it. A succeeded refund is returned as
it is, so a double click or two operators retrying at once move the money
once and both get `200`.

| Status | `code`              | When                                                        |
| ------ | ------------------- | ----------------------------------------------------------- |
| `400`  | `refund_not_failed` | The refund is pending: an attempt is in progress.           |
| `400`  | `invalid_data`      | The body has any field.                                     |
| `404`  | `refund_not_found`  | The Order owes no full refund (unknown or never cancelled). |

## Operator cancellation (#199, #293)

### GET /admin/orders/{id}/operator-cancel

The Full refund a cancellation would owe now, for the confirmation step:
everything captured and not yet refunded, with the same exact calculation the
cancellation commits. Read-only.

**Actor:** MTOGO operator (admin user), as below.

| Query               | Type   | Required | Rules                                                                                   |
| ------------------- | ------ | -------- | --------------------------------------------------------------------------------------- |
| `refund_percentage` | number | no       | `25`, `50` or `75` for Cancel with partial refund (#293); left out for the Full refund. |

**Success:** `200` with
`{ "preview": { "order_id": "order_01...", "refund": { "amount_including_vat": 190, "currency_code": "dkk" } } }`;
`refund` is `null` when nothing captured is left to refund (without
`refund_percentage`). With
`refund_percentage=50` the refund also carries the share, what the Customer
paid and what MTOGO retains:
`{ "amount_including_vat": 95, "currency_code": "dkk", "refund_percentage": 50, "retained_amount_including_vat": 95, "paid_amount_including_vat": 190 }`.
The refund is the share of the refundable amount rounded once to two
decimals, halves away from zero; refund and retained amount add up to that
refundable amount. `paid_amount_including_vat` is everything captured on the
payment (#312), the figure the cancellation records. It equals refund plus
retained unless part of the payment was already refunded outside MTOGO's
flows, for example DKK 200 paid and DKK 50 refunded by hand: 50% refunds 75,
retains 75 and shows 200 paid.

With `refund_percentage` the preview decides with the same rule as the
cancellation (#311) and refuses what `POST` would refuse, with the same code,
so the confirmation never shows amounts for a cancellation the server
refuses. An Order already cancelled is no refusal. Without
`refund_percentage` nothing is refused but an unknown Order.

| Status | `code`                    | When                                                                       |
| ------ | ------------------------- | -------------------------------------------------------------------------- |
| `400`  | `invalid_data`            | `refund_percentage` is not 25, 50 or 75 (`refund_percentage_invalid`).     |
| `400`  | `order_not_accepted`      | With `refund_percentage`: the Order is not accepted, or no longer active.  |
| `400`  | `order_delivered`         | With `refund_percentage`: the Order, or its delivery, is delivered.        |
| `400`  | `preparation_not_started` | With `refund_percentage`: preparation has not started; only a Full refund. |
| `400`  | `nothing_to_refund`       | With `refund_percentage`: nothing captured is left to refund.              |
| `404`  | `order_not_found`         | No paid Order with this id.                                                |

### POST /admin/orders/{id}/operator-cancel

Cancels an accepted, unfinished Order with a full refund. Allowed while the
Order is `accepted`, `preparing` or `ready`, also when its delivery is
assigned or picked up.

**Actor:** MTOGO operator (admin user, session or bearer). Restaurant staff,
Delivery agents and signed-out callers get `401` from Medusa's `/admin`
authentication, without effects.

| Field               | Type   | Required | Rules                                                                                                                              |
| ------------------- | ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `reason`            | string | yes      | Control characters removed and trimmed; must not be empty afterwards; at most 1000 characters. Kept for operators only.            |
| `refund_percentage` | number | no       | `25`, `50` or `75`: Cancel with partial refund (#293; ADR-0025), only once preparation started. Left out: Cancel with full refund. |

```json
{ "reason": "Restaurant lost power" }
```

With `refund_percentage` the obligation owes that share of the refundable
amount, rounded as in the preview, and records `refund_percentage`,
`retained_amount` and `paid_amount` (everything captured, #312). The Restaurant's prepared-food credit is the same as for a
Full refund: full food value excluding VAT, no commission, funded by MTOGO.
A repeat with another percentage, or none, returns the first recorded
outcome. The response's `refund` then also carries `refund_percentage`,
`retained_amount_including_vat` and `paid_amount_including_vat`; all three
are `null` for a Full refund. `paid_amount_including_vat` is read from the
obligation, so a retry or a later payment change never moves it.
`GET /admin/refunds` lists the `refund_percentage` and `paid_amount` of each
refund, and the Customer's `GET /store/orders/{id}/progress` carries
`paid_amount_including_vat`, never the reason.

Under the Order's guard, the cancellation (`operator_cancelled`, the operator
as actor, the reason), the full-refund obligation and, when preparation had
started, the MTOGO-funded prepared-food credit commit together; the delivery
ends as `cancelled`, the agent is free for new work and the Order's open
attention is resolved. Then the refund is attempted as the operator's and
native Medusa cancellation follows. A repeat, or a second request racing the
first, returns the recorded outcome with `cancelled_now: false` and cancels
nothing again; if an interrupted request left the delivery active, the repeat
ends it as `cancelled`.

**Success:** `200`

```json
{
  "cancellation": {
    "order_id": "order_01...",
    "cancelled_now": true,
    "cancellation": {
      "category": "operator_cancelled",
      "cancelled_at": "2026-11-24T10:29:15.000Z",
      "effective_at": "2026-11-24T10:29:15.000Z",
      "cancelled_by": "user_01...",
      "reason": "Restaurant lost power"
    },
    "delivery": {
      "outcome": "cancelled",
      "ended_at": "2026-11-24T10:29:15.000Z"
    },
    "refund": {
      "status": "succeeded",
      "amount_including_vat": 190,
      "currency_code": "dkk",
      "last_attempted_at": "2026-11-24T10:29:15.000Z",
      "succeeded_at": "2026-11-24T10:29:15.000Z"
    },
    "food_credit": {
      "amount_excluding_vat": 152,
      "currency_code": "dkk",
      "funded_by": "mtogo"
    }
  }
}
```

`refund.status` is `failed` when the provider failed: the Order stays
cancelled and the refund is listed by `GET /admin/refunds` for a retry.
`food_credit` is `null` when preparation had not started. `reason` is `null`
for a cancellation by anyone else.

| Status | `code`                    | When                                                                                                                     |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `400`  | `order_not_accepted`      | The Order is still awaiting Restaurant acceptance.                                                                       |
| `400`  | `order_delivered`         | The handover was confirmed.                                                                                              |
| `400`  | `preparation_not_started` | `refund_percentage` was sent but the Restaurant had not started preparing: cancel with a full refund instead.            |
| `400`  | `nothing_to_refund`       | `refund_percentage` was sent but no captured payment is left to refund: cancel with a full refund instead.               |
| `400`  | `invalid_data`            | `reason` is missing, blank, not text or another field was sent (`operator_cancellation_reason_required` in the message). |
| `400`  | `invalid_data`            | `refund_percentage` is not 25, 50 or 75 (`refund_percentage_invalid`).                                                   |
| `400`  | `invalid_data`            | `reason` is longer than 1000 characters (`field_too_long`).                                                              |
| `404`  | `order_not_found`         | No paid Order with this id.                                                                                              |
| `409`  | `order_changed`           | Another change to the Order won the guarded write; read it again.                                                        |

## Supported HTTP methods

The file based routing supports the following HTTP methods:

- GET
- POST
- PUT
- PATCH
- DELETE
- OPTIONS
- HEAD

You can define a handler for each of these methods by exporting a function with the name of the method in the paths `route.ts` file.

For example:

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  // Handle GET requests
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  // Handle POST requests
}

export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  // Handle PUT requests
}
```

## Parameters

To create an API route that accepts a path parameter, create a directory within the route's path whose name is of the format `[param]`.

For example, if you want to define a route that takes a `productId` parameter, you can do so by creating a file called `/api/products/[productId]/route.ts`:

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { productId } = req.params

  res.json({
    message: `You're looking for product ${productId}`,
  })
}
```

To create an API route that accepts multiple path parameters, create within the file's path multiple directories whose names are of the format `[param]`.

For example, if you want to define a route that takes both a `productId` and a `variantId` parameter, you can do so by creating a file called `/api/products/[productId]/variants/[variantId]/route.ts`.

## Using the container

The Medusa container is available on `req.scope`. Use it to access modules' main services and other registered resources:

```ts
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const productModuleService = req.scope.resolve("product")

  const [, count] = await productModuleService.listAndCount()

  res.json({
    count,
  })
}
```

## Middleware

You can apply middleware to your routes by creating a file called `/api/middlewares.ts`. This file must export a configuration object with what middleware you want to apply to which routes.

For example, if you want to apply a custom middleware function to the `/store/custom` route, you can do so by adding the following to your `/api/middlewares.ts` file:

```ts
import { defineMiddlewares } from "@medusajs/framework/http"
import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http"

async function logger(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  console.log("Request received")
  next()
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/custom",
      middlewares: [logger],
    },
  ],
})
```

The `matcher` property can be either a string or a regular expression. The `middlewares` property accepts an array of middleware functions.

## Restaurant registration and setup

Every `/admin/restaurants` route requires a `user` actor (MTOGO operator), using
session or bearer authentication. Missing authentication returns `401`; Customer
and Restaurant staff tokens are refused (`401` or `403`). All mutations run
compensated workflows. Admin turns warning and eligibility codes into English.

### POST /admin/restaurants

Registers an Inactive, Closed Restaurant. All fields are required.

| Field                 | Type   | Required | Rules                                |
| --------------------- | ------ | -------- | ------------------------------------ |
| `name`                | string | yes      | Trimmed, nonblank, at most 255 chars |
| `address_street`      | string | yes      | Trimmed, nonblank, at most 255 chars |
| `address_postal_code` | string | yes      | Exactly four ASCII digits            |
| `address_city`        | string | yes      | Trimmed, nonblank, at most 255 chars |
| `contact_phone`       | string | yes      | Trimmed, nonblank, at most 255 chars |
| `contact_email`       | string | yes      | Valid email, at most 255 chars       |

```json
{
  "name": "Pizzeria Nørrebro",
  "address_street": "Nørrebrogade 1",
  "address_postal_code": "2200",
  "address_city": "København N",
  "contact_phone": "+45 12 34 56 78",
  "contact_email": "kontakt@pizzeria.example"
}
```

**Success:** `200` with `{ "restaurant": { ... }, "warnings": [] }`. Restaurant
includes `id`, the registration fields, `is_active`, `is_open`, timestamps,
`receiving_new_orders` and `reason` (`restaurant_inactive` initially). The internal
address-comparison key is never returned. No delivery area is inferred from the
pickup address. Participation/opening fields are rejected in request bodies.

A matching address still saves successfully, with:

```json
{
  "warnings": [
    { "code": "same_pickup_address", "restaurant_ids": ["res_existing"] }
  ]
}
```

**Failures:** `400` for invalid/missing fields or unknown properties. Validation
messages name the field; email and postal-code errors include
`contact_email:email_invalid` or `address_postal_code:postal_code_invalid`.

### GET /admin/restaurants

**Actor:** MTOGO operator. **Success:** `200` with
`{ "restaurants": [...], "count": 1, "limit": 20, "offset": 0 }`.

| Query    | Type    | Default | Rules                                     |
| -------- | ------- | ------- | ----------------------------------------- |
| `q`      | string  | absent  | Name or pickup postal code, max 255 chars |
| `limit`  | integer | 20      | 1–100                                     |
| `offset` | integer | 0       | Zero or greater                           |

Results are newest first, with ID as the tie breaker. Each result includes
participation, opening and Receiving new Orders status as above. With the
`opening_hours` flag on, a result also has `next_change`, exactly as on the
detail below. **Failure:** `400` for invalid pagination or query input.

### GET /admin/restaurants/{id}

**Actor:** MTOGO operator. **Success:** `200` with `{ "restaurant": { ... } }`:
the registration fields and status, plus the setup below. **Failure:** `404` if
unknown. Create, update and every setup route return this same Restaurant.

```json
{
  "restaurant": {
    "id": "res_01...",
    "name": "Pizzeria Nørrebro",
    "is_active": false,
    "is_open": false,
    "receiving_new_orders": false,
    "reason": "restaurant_inactive",
    "delivery_area_postal_codes": ["2100", "2200"],
    "delivery_area": [
      { "postal_code": "2100", "name": "København Ø" },
      { "postal_code": "2200", "name": "København N" }
    ],
    "commercial_terms": {
      "terms_version": "common_mvp_v1",
      "amounts_exclude_vat": true,
      "commission_tiers": [
        { "from_amount": 0, "to_amount": 100, "rate_percent": 6 },
        { "from_amount": 100, "to_amount": 500, "rate_percent": 5 },
        { "from_amount": 500, "to_amount": 1000, "rate_percent": 4 },
        { "from_amount": 1000, "to_amount": null, "rate_percent": 3 }
      ],
      "monthly_service_fee": { "amount": 100, "currency_code": "dkk" },
      "agreement": {
        "terms_version": "common_mvp_v1",
        "agreed_at": "2026-11-11T20:30:00.000Z",
        "recorded_by": { "id": "user_01...", "email": "operator@example.test" }
      }
    },
    "staff": {
      "pending": [
        {
          "id": "rstf_01...",
          "name": "Mette Jensen",
          "email": "mette@pizzeria.example",
          "status": "pending",
          "invited_by": "user_01...",
          "created_at": "2026-11-12T09:00:00.000Z",
          "accepted_at": null,
          "revoked_at": null,
          "revoked_by": null,
          "invitation": {
            "expires_at": "2026-11-13T09:00:00.000Z",
            "invite_link": "http://localhost:8100/invite?token=eyJ..."
          }
        }
      ],
      "authorized": [
        {
          "id": "rstf_02...",
          "name": "Jonas Holm",
          "email": "jonas@pizzeria.example",
          "status": "authorized",
          "invited_by": "user_01...",
          "created_at": "2026-11-11T09:00:00.000Z",
          "accepted_at": "2026-11-11T09:30:00.000Z",
          "revoked_at": null,
          "revoked_by": null,
          "invitation": null,
          "revoke_warnings": ["last_authorized_staff"]
        }
      ],
      "former": []
    },
    "menu": { "published_dish_count": 0 },
    "readiness": {
      "can_activate": false,
      "requirements": [
        { "code": "pickup_address_missing", "missing": false },
        { "code": "contacts_missing", "missing": false },
        { "code": "authorized_staff_missing", "missing": true },
        { "code": "commercial_terms_missing", "missing": false },
        { "code": "published_menu_missing", "missing": true },
        { "code": "delivery_area_missing", "missing": false }
      ]
    }
  }
}
```

Postal codes are sorted. `delivery_area` names each code from the postal code
register; `name` is `null` for a code the register no longer has. `agreement` is `null` until terms are recorded; the
tiers and fee are always present for display. `recorded_by.email` is `null` if
the operator no longer exists. `readiness.requirements` always lists all six
requirements in this order. `staff` groups staff oldest first: `pending` with
their invitation's expiry and link, `authorized`, and `former` (revoked).
`invitation` is `null` for authorized and former staff. Each authorized staff
member carries `revoke_warnings`, the warnings Admin confirms before revoking
them: `["last_authorized_staff"]` when they are the only authorized staff
member, otherwise `[]`. With the `opening_hours` flag on and opening hours set,
the only authorized staff member gets `["opening_hours_will_open"]` instead: the
hours keep opening the Restaurant with nobody to accept Orders, so Admin says
that and suggests deactivating it (#276). Former staff have `revoked_at` and `revoked_by`
(`{ "id", "email" }`, with `email` `null` if the operator no longer exists).
Only authorized staff meet `authorized_staff_missing`. `menu.published_dish_count`
counts the products linked to the Restaurant with status `published`; sold-out
dishes count.

With the `opening_hours` flag on, the detail also has `opening_hours`, the
week staff set in the partner app, read-only for operators (#276):

```json
"opening_hours": [
  { "weekday": 2, "opens_at": 660, "closes_at": 840 },
  { "weekday": 5, "opens_at": 1020, "closes_at": 120 }
]
```

`weekday` is ISO (1 Monday to 7 Sunday); `opens_at` and `closes_at` are minutes
after Copenhagen midnight. A `closes_at` before `opens_at` ends the next day,
and the period stays under the weekday it starts. Periods are sorted by weekday
and opening time; `[]` means no opening hours. With the flag off the field is
absent. Operators have no route to change hours or to open or close.

With the flag on, an active Restaurant whose hours will change it also has
`next_change`, the same change staff see on the partner Overview (#275): the
next closing while it is open, the next opening while it is closed.

```json
"next_change": { "kind": "open", "at": "2026-12-04T10:00:00.000Z" }
```

`kind` is `open` or `closed`, and `at` is an ISO instant. The field is absent
for an inactive Restaurant, a Restaurant without hours, and with the flag off.

### POST /admin/restaurants/{id}

**Actor:** MTOGO operator. Updates any subset of the six registration fields;
at least one is required, and supplied fields follow the creation rules.
Omitted fields remain unchanged. **Success:** `200` with
`{ "restaurant": { ... }, "warnings": [] }`. Address warnings exclude the edited
Restaurant itself. **Failures:** `400` for invalid, empty or unknown fields;
`404` for an unknown Restaurant. Participation and opening cannot be changed here.

### POST /admin/restaurants/{id}/delivery-area-postal-codes

**Actor:** MTOGO operator. Adds one postal code to the delivery area. The code
must exist in the Danish postal code register. Adding one the Restaurant already
serves changes nothing.

| Field         | Type   | Required | Rules                                    |
| ------------- | ------ | -------- | ---------------------------------------- |
| `postal_code` | string | yes      | Exactly four ASCII digits, no whitespace |

```json
{ "postal_code": "2200" }
```

**Success:** `200` with `{ "restaurant": { ... } }` as in the GET above.

| Status | When                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------- |
| `400`  | Not four digits or not in the register (message contains `postal_code_invalid`), missing or unknown field |
| `404`  | Unknown Restaurant                                                                                        |

### POST /admin/restaurants/{id}/delivery-area-postal-codes/batch

**Actor:** MTOGO operator. Adds and removes postal codes in one all-or-nothing
change, for example a whole town. Codes already served are not added twice, and
codes the Restaurant does not serve are ignored on removal.

| Field    | Type     | Required              | Rules                                                |
| -------- | -------- | --------------------- | ---------------------------------------------------- |
| `add`    | string[] | one of `add`/`remove` | At most 1,100 four-digit codes, each in the register |
| `remove` | string[] | one of `add`/`remove` | At most 1,100 four-digit codes; none also in `add`   |

```json
{ "add": ["1050", "1051", "2100"], "remove": ["2200"] }
```

**Success:** `200` with `{ "restaurant": { ... } }` as in the GET above.

An active Restaurant always keeps at least one postal code: a change that
would leave it none is refused and changes nothing. Replacing every code in one
change (`add` and `remove` together) is allowed.

| Status | When                                                                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | Both lists empty, a code in both, too many codes, unknown field, or codes not in the register (`postal_code_invalid: 0000, 9999`, nothing changes) |
| `400`  | `not_allowed` with `last_postal_code_while_active`: the change would leave an active Restaurant without a delivery area                            |
| `404`  | Unknown Restaurant                                                                                                                                 |

### GET /admin/postal-codes

**Actor:** MTOGO operator. Searches the Danish postal code register, which the
`postal-code` module documents. Without `q` it returns the whole register.

| Query | Type   | Default | Rules                                                                                   |
| ----- | ------ | ------- | --------------------------------------------------------------------------------------- |
| `q`   | string | absent  | At most 255 chars. Matches the phrase in a town or municipality name, or a code's start |

**Success:** `200` with every match, sorted by code:

```json
{
  "postal_codes": [
    {
      "postal_code": "2200",
      "name": "København N",
      "municipality": "Københavns Kommune, Frederiksberg Kommune"
    }
  ]
}
```

**Failure:** `400` for a `q` over 255 characters.

### DELETE /admin/restaurants/{id}/delivery-area-postal-codes/{postal_code}

**Actor:** MTOGO operator. Removes one postal code. Removing one the Restaurant
does not serve changes nothing. **Success:** `200` with
`{ "restaurant": { ... } }`.

| Status | When                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------- |
| `400`  | `postal_code` in the path is not four digits (`postal_code_invalid`)                            |
| `400`  | `not_allowed` with `last_postal_code_while_active`: it is the last code of an active Restaurant |
| `404`  | Unknown Restaurant                                                                              |

### POST /admin/restaurants/{id}/commercial-terms

**Actor:** MTOGO operator. Records that the Restaurant agreed to the Common MVP
terms v1, with the current time as `agreed_at` and the signed-in operator as
`recorded_by`. Recording again while an agreement exists changes nothing.

| Field           | Type   | Required | Rules                   |
| --------------- | ------ | -------- | ----------------------- |
| `terms_version` | string | yes      | Exactly `common_mvp_v1` |

```json
{ "terms_version": "common_mvp_v1" }
```

**Success:** `200` with `{ "restaurant": { ... } }`.

| Status | When                                       |
| ------ | ------------------------------------------ |
| `400`  | Missing or other version, or unknown field |
| `404`  | Unknown Restaurant                         |

### DELETE /admin/restaurants/{id}/commercial-terms

**Actor:** MTOGO operator. Removes the current agreement; it stays soft-deleted
in the database. Removing when none is recorded changes nothing. An active
Restaurant always keeps agreed terms, so deactivate it first. **Success:** `200`
with `{ "restaurant": { ... } }`.

| Status | When                                                                      |
| ------ | ------------------------------------------------------------------------- |
| `400`  | `not_allowed` with `commercial_terms_required_while_active`: it is active |
| `404`  | Unknown Restaurant                                                        |

### POST /admin/restaurants/{id}/staff-invitations

**Actor:** MTOGO operator. Invites a person as pending staff and returns a
one-time invite link to the partner app, valid for 24 hours. The operator sends
the link themselves; no email is sent. `invited_by` is the signed-in operator.

| Field   | Type   | Required | Rules                                |
| ------- | ------ | -------- | ------------------------------------ |
| `name`  | string | yes      | Trimmed, nonblank, at most 255 chars |
| `email` | string | yes      | Trimmed, valid email, max 255 chars  |

```json
{ "name": "Mette Jensen", "email": "mette@pizzeria.example" }
```

**Success:** `200` with the pending staff member, the invitation and the
Restaurant as in the GET above:

```json
{
  "staff": {
    "id": "rstf_01...",
    "name": "Mette Jensen",
    "email": "mette@pizzeria.example",
    "status": "pending"
  },
  "invitation": {
    "staff_id": "rstf_01...",
    "expires_at": "2026-11-13T09:00:00.000Z",
    "invite_link": "http://localhost:8100/invite?token=eyJ..."
  },
  "restaurant": { "...": "..." }
}
```

The link is `<PARTNER_PUBLIC_URL>/invite?token=<token>`; see the backend
environment template.

| Status | When                                                                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400`  | `code: "email_has_login"`: the email (ignoring case) has an MTOGO login of any kind, or belongs to pending or authorized staff of any Restaurant |
| `400`  | Missing or blank name, missing or invalid email (`email:email_invalid`), or unknown field                                                        |
| `404`  | Unknown Restaurant                                                                                                                               |

### POST /admin/restaurants/{id}/staff-invitations/{staff_id}/resend

**Actor:** MTOGO operator. Issues a new token and a new 24-hour expiry for a
pending invitation. The previous link stops working. No body. **Success:** `200`
with `{ "staff": { ... }, "invitation": { ... }, "restaurant": { ... } }` as
above.

| Status | When                                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------- |
| `404`  | Unknown Restaurant, or `code: "staff_invitation_not_found"`: no pending staff with that id at this Restaurant |

### DELETE /admin/restaurants/{id}/staff-invitations/{staff_id}

**Actor:** MTOGO operator. Cancels a pending invitation: the pending staff
member is deleted with the invitation and its token, so the link stops working
and the email can be invited again. **Success:** `200` with
`{ "restaurant": { ... } }`. **Failure:** `404` as for resend.

### POST /admin/restaurants/{id}/staff/{staff_id}/revoke

**Actor:** MTOGO operator. Revokes an authorized staff member's access. It takes
effect on their next partner request, even with an unexpired token, and signing
in again is refused the same way (`403 staff_access_revoked`). The staff member
moves to `former` with `revoked_at` and `revoked_by`, and no longer counts for
readiness. Revoking the last authorized staff member is allowed; Admin first
shows the `last_authorized_staff` warning, or `opening_hours_will_open` when
the Restaurant has opening hours, from the Restaurant detail. The
Restaurant's `is_active` and `is_open` do not change. Revoking staff that is
already revoked changes nothing and keeps the first revocation. No body.

```bash
curl -X POST http://localhost:9000/admin/restaurants/$ID/staff/$STAFF_ID/revoke \
  -H "Authorization: Bearer $TOKEN"
```

**Success:** `200` with `{ "restaurant": { ... } }`, the Restaurant detail.

| Status | When                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `401`  | Not signed in as an operator (no token, a Customer token or a staff token)                                                                                        |
| `404`  | Unknown Restaurant, or `code: "authorized_staff_not_found"`: no authorized or revoked staff with that id at this Restaurant (pending staff are cancelled instead) |

### POST /admin/restaurants/{id}/activate

**Actor:** MTOGO operator. Activates the Restaurant after checking the six
activation requirements again on the server, so a stale page cannot activate an
incomplete Restaurant (ADR-0008). Takes no body. The Restaurant becomes
`is_active: true` and stays `is_open: false` until its staff open it. Under the
Restaurant's lock it records an `activated` history entry with the operator and
emits `restaurant.activated` with `{ "id": "res_..." }`. Activating an active
Restaurant returns the current state, records nothing and emits nothing.

**Success:** `200` with `{ "restaurant": { ... } }` as in the GET above.

**Refusal:** `400` `not_allowed` when requirements are missing. The message
names the missing codes in checklist order, and `missing` lists them for the UI:

```json
{
  "type": "not_allowed",
  "message": "activation_requirements_missing: published_menu_missing",
  "missing": ["published_menu_missing"]
}
```

| Status | When                                 |
| ------ | ------------------------------------ |
| `400`  | One or more requirements are missing |
| `401`  | Not signed in as an operator         |
| `404`  | Unknown Restaurant                   |

### POST /admin/restaurants/{id}/deactivate

**Actor:** MTOGO operator. Stops the Restaurant's participation: it becomes
`is_active: false` and `is_open: false`, so reactivating it later never brings
Orders by surprise. Under the Restaurant's lock it records a `deactivated`
history entry with the operator and the reason, and emits
`restaurant.deactivated` with `{ "id": "res_..." }`. When the Restaurant was
open it first records `closed` with the operator as actor, so newest first
shows `deactivated` on top, and also emits `restaurant.closed`. Deactivating an inactive Restaurant returns the
current state, records nothing and emits nothing. Existing Orders are not
touched.

| Field    | Type   | Required | Rules                                                              |
| -------- | ------ | -------- | ------------------------------------------------------------------ |
| `reason` | string | yes      | Not blank after trimming, at most 1,000 characters; stored trimmed |

```json
{ "reason": "Hygiene inspection pending" }
```

**Success:** `200` with `{ "restaurant": { ... } }` as in the GET above.
Reactivation is `POST /admin/restaurants/{id}/activate`: it checks the
activation requirements again and leaves the Restaurant Closed.

| Status | When                                                                                                                                   |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `invalid_data`: the reason is missing, empty, blank or not text (`reason:deactivation_reason_required`), too long, or an unknown field |
| `401`  | Not signed in as an operator                                                                                                           |
| `404`  | Unknown Restaurant                                                                                                                     |

### GET /admin/restaurants/{id}/history

**Actor:** MTOGO operator. Lists one page of the Restaurant's history entries,
newest first. Query: `limit` (1–100, default 20) and `offset` (0 or more,
default 0); `count` is the total number of entries. Entries recorded together
share their time and keep their order by `id`.
Entries are append-only. `actor_name` is the actor's name when the entry was
recorded: an operator's first and last name, or their email when Admin has no
name for them. A change made by opening hours (#275) has `actor_type`
`opening_hours`, the Restaurant's id as `actor_id` and `actor_name`
`"Opening hours"`. `reason` is set only for `deactivated`.

```json
{
  "history": [
    {
      "id": "rshe_01...",
      "kind": "activated",
      "occurred_at": "2026-11-13T09:30:00.000Z",
      "actor_type": "user",
      "actor_id": "user_01...",
      "actor_name": "Lene Holm",
      "reason": null
    }
  ],
  "count": 1,
  "limit": 20,
  "offset": 0
}
```

`kind` is `activated`, `deactivated`, `opened` or `closed`; `actor_type` is
`user` or `restaurant_staff`.

| Status | When                         |
| ------ | ---------------------------- |
| `400`  | `limit` or `offset` invalid  |
| `401`  | Not signed in as an operator |
| `404`  | Unknown Restaurant           |

### POST /admin/restaurants/check-pickup-address

**Actor:** MTOGO operator. Previews a duplicate warning before saving. Takes
`address_street`, `address_postal_code`, `address_city` with the rules above and
optional `exclude_id` for edits. **Success:** `200` with `{ "warnings": [] }` or
the `same_pickup_address` warning shown above. **Failure:** `400` for invalid input.
The create/update response checks again; a preview never reserves an address.

### GET /admin/restaurants/{id}/statements and GET /admin/restaurants/{id}/statements/{month}

**Actor:** MTOGO operator (`user`, session or bearer). Any Restaurant, active or
inactive. Read-only operator view of the Restaurant's monthly statements (#232,
spec #52 §10). Both routes run the same read as
the staff routes
(`GET /partner/restaurants/{id}/statements[/{month}]`, below),
so the query, validation, ordering and response body are identical, apart
from the `verified_at` time. Authentication is the only authorization step.
Later financial kinds reach operators with no operator-specific code: closure
snapshots, fee evidence, the adjustment breakdown and original-month links
(#230) arrive exactly as staff get them. There is no financial mutation
endpoint.

Query: `limit` (1-50, default 20) and `offset` (default 0), as for staff.
**Success:** `200` with `{ restaurant, statements, count, limit, offset,
verified_at }` from the list route, or `{ statement, entries, count, limit,
offset }` for one month, exactly as the staff routes document below.

```bash
curl "http://localhost:9000/admin/restaurants/$RESTAURANT_ID/statements/2026-11?limit=20&offset=0" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

| Status | When                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------ |
| `400`  | `{month}` is not a real `YYYY-MM` month, or `limit`/`offset` is outside 1–50 / 0+                      |
| `401`  | Signed out, or a Customer, Restaurant staff or Delivery agent token                                    |
| `404`  | `code: "statement_not_found"`: unknown Restaurant, a future month or one before the Restaurant existed |

### GET /admin/operations/open-orders

**Actor:** MTOGO operator (`user`, session or bearer); anyone else gets `401`.
The Operations page's Open Orders table (#293): every accepted Order that is
not cancelled and has no delivery outcome, across all Restaurants, oldest
acceptance first.

| Query    | Type   | Required | Rules                 |
| -------- | ------ | -------- | --------------------- |
| `limit`  | number | no       | 1–50, default 20.     |
| `offset` | number | no       | 0 or more, default 0. |

**Success:** `200`

```json
{
  "open_orders": [
    {
      "order_id": "order_01...",
      "order_reference": 1042,
      "restaurant": { "id": "rest_01...", "name": "Pizzeria Nørrebro" },
      "stage": "accepted_or_preparing",
      "accepted_at": "2026-12-03T11:02:00.000Z",
      "preparation_started_at": "2026-12-03T11:04:00.000Z",
      "total": { "amount_including_vat": 95, "currency_code": "dkk" },
      "available_actions": ["cancel_with_partial_refund"]
    }
  ],
  "count": 1,
  "limit": 20,
  "offset": 0
}
```

`stage` follows the Open Orders by stage rule (#259). `available_actions` is
empty until preparation started; it is a hint, and
`POST /admin/orders/{id}/operator-cancel` decides under the Order's guard.

| Status | `code`         | When                                                           |
| ------ | -------------- | -------------------------------------------------------------- |
| `400`  | `invalid_data` | `limit` outside 1–50, a negative `offset` or an unknown field. |
| `401`  | -              | Not signed in as an operator (staff, agents, signed out).      |

### GET /admin/operations

**Actor:** MTOGO operator (`user`, session or bearer). How the platform is
doing right now (#54). The default-off Feature flag that hid it was removed
after #54 was accepted (#282, ADR-0022). The route runs
`readAdminOperationsWorkflow` with the platform scope and the server's time as
`now`; every figure is calculated for that one moment, which the response
returns as `as_of`. Simultaneous requests for the same scope and range share
one read while it is running, if made within the same five seconds (#330);
nothing is kept afterwards. #259 adds Open Orders by
stage, #260 unassigned deliveries, attention and unresolved Full refunds,
the Order volume comes from #261, Order processing time and Delivery
transit time from #262, and the Unfulfilled Order rate and the Customer
rating from #263.

Query (#264): `restaurant_id`, optional. Without it every figure covers all
Restaurants and `scope` is `{ type: "platform" }`. With it,
`readAdminOperationsWorkflow` first checks the Restaurant exists (a
deactivated one does), then every figure covers that Restaurant only, with
`scope: { type: "restaurant", restaurant_id }` and `customer_rating: null`.
Its figures are the ones its staff get from
`GET /partner/restaurants/{id}/operations`, plus the operator-only ones.

Query (#267): `range`, optional: `7_days` (the default), `30_days`,
`12_weeks` or `12_months`. It sets the complete Copenhagen periods
`placements_per_day` and `times_per_day` look back over, below; every other
figure keeps its own period, and the last 24 hours keep comparing with the
previous seven days.

```bash
curl "http://localhost:9000/admin/operations?restaurant_id=$RESTAURANT_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Success:** `200` with
`{ as_of, scope: { type: "platform" }, open_orders: { period, total, stages, exclusions } }`.
`period` is `{ at }`, the moment, since Open Orders are a state rather than a
range of time; `exclusions` is always empty, because being open needs no
recorded time.
`stages` always lists the five stages in this order, each `{ stage, count }`
and zero when empty: `awaiting_acceptance`, `accepted_or_preparing`,
`ready_unassigned`, `assigned_not_picked_up` and `picked_up`. An Open Order is
an Order that is not cancelled and has no delivery outcome, with or without a
placement time. Total and stages come from one query, so they always add up.

The response also carries three counts of work waiting (#260), each with
`period: { at }` and empty `exclusions`:

- `unassigned_deliveries: { total, waiting_over_ten_minutes }`: Open Orders
  whose delivery has no assigned agent, and those accepted strictly more than
  ten minutes before `as_of`.
- `attention: { total, types }`: raised, unresolved attention items on
  deliveries that have not ended, the same items `GET /admin/deliveries/attention`
  lists. `types` names all six types in that page's order, each
  `{ type, count }`, zero when empty. The `unassigned` entry also has
  `waiting_unassigned_orders`: how many of its items are on Orders counted in
  `waiting_over_ten_minutes`, so one Order is not read as two problems.
- `full_refunds: { total, pending, failed }`: Full refunds still owed, the
  same ones `GET /admin/refunds` lists; succeeded refunds are not counted.

And three measures of Order volume (#261), each with a `period` of
`{ starts_at, ends_at }` (inclusive, exclusive) and empty `exclusions`, since
Orders are selected by placement time and a legacy Order without one is in no
period:

- `placements: { total, cancelled: { total, categories } }`: Orders placed in
  the last 24 hours, from `as_of` minus 24 hours to `as_of`. `cancelled`
  counts those placements now cancelled; they stay in `total`. `categories`
  names all five cancellation categories, each `{ category, count }`, in the
  order `restaurant_rejected`, `acceptance_timeout`, `customer_cancelled`,
  `unassigned_timeout`, `operator_cancelled`.
- `orders_per_hour: { total, hours }`: placements in each of the 24 Copenhagen
  clock hours ending with the current one; `period` runs from the start of the
  first hour to `as_of`. Each hour is
  `{ starts_at, local_time, utc_offset, is_current, count }`, oldest first:
  `local_time` is the Copenhagen clock time as `HH:00`, `utc_offset` is
  `+01:00` or `+02:00`, `is_current` marks the current hour and an hour without
  Orders is `0`. On the night the clocks go back, `02:00` appears twice with
  different offsets; on the night they go forward there is no `02:00`.
- `placements_per_day: { range, unit, total, periods, average_per_period }`:
  placements in each complete Copenhagen period of `range` before the current
  one (#267): 7 or 30 days (`unit: "day"`), 12 ISO weeks from Monday 00:00
  (`"week"`) or 12 calendar months (`"month"`). `periods` lists every one,
  oldest first, as `{ starts_on, ends_on, iso_week, count }`: its first and
  last Copenhagen date as `YYYY-MM-DD`, the ISO week as `YYYY-Www` (`null`
  unless `unit` is `"week"`) and `0` when no Order was placed. `period` runs
  from Copenhagen midnight starting the first period to midnight starting the
  current one. `average_per_period` is `total` divided by the number of
  periods, rounded to one decimal (ADR-0015): a period without Orders, a 23-
  or 25-hour day, a week with a clock change and February each count as one.
  ISO week 53 of 2026 (28 December to 3 January) is one week.
- `busy_hours: { period, weeks, total, days, busiest, exclusions }`: Busy
  hours (#269), over the 4 complete ISO weeks before the current one,
  whatever `range` is. `weeks` lists them oldest first as
  `{ starts_on, ends_on, iso_week }`, and `period` runs from Monday 00:00
  Copenhagen time starting the first to Monday 00:00 starting the current
  week. `days` holds Monday to Sunday as `{ weekday, hours }` (`weekday` `1`
  to `7`), each with 24 `{ hour, local_time, average }`: the Orders placed in
  that weekday and Copenhagen clock hour across the 4 weeks divided by 4, to
  one decimal, `0` without Orders and cancellations included. Both 02:00
  hours of the night the clocks go back count into `02:00`; the missing
  `02:00` of the night they go forward counts `0` for that week (ADR-0015).
  `busiest` is `{ weekday, local_time, average }` for the hour with the most
  placements, the earlier on a tie, or `null` without Orders.

And two average times (#262) for the Orders handed over in the last 24 hours
(the same `period` as `placements`, selected by handover time), each
`{ period, included, average_seconds, exclusions }`. `average_seconds` is
whole seconds, or `null` when `included` is `0`; an Order missing a time is
counted in `exclusions` by reason, never averaged as zero, and every reason is
named, `0` when none:

- `processing_time`: placement to handover. Cancelled and not-delivered Orders
  are never in it. Exclusions are `no_placement_time` (a legacy Order handed
  over in the period), `no_handover_time` (a delivered Order without a
  handover time, placed in the period) and `scheduled_order` (#304: a
  Scheduled Order handed over in the period, which waits for its requested
  time, so it is never averaged with as soon as possible Orders).
- `delivery_transit_time`: pickup to handover, Scheduled Orders included. The
  exclusion is `no_pickup_time`.

Both also carry `previous_7_days_average_seconds`, the same measure's average
over the previous seven complete Copenhagen days whatever `range` is, and
`change_from_previous_7_days_percent`: how much their average differs from
it, as a whole percent. Negative is faster, positive slower, and `null` when
either has no average.

`times_per_day: { range, unit, period, processing_time, delivery_transit_time, periods }`
covers the same periods as `placements_per_day`, selected by handover time.
`processing_time` and `delivery_transit_time` are the measures over the
whole range, with their exclusions, shaped like the 24-hour ones without the
comparison. `periods` lists every period oldest first, each
`{ starts_on, ends_on, iso_week, processing_time: { included, average_seconds }, delivery_transit_time: { included, average_seconds } }`;
a period without handovers has `included: 0` and `average_seconds: null`.

`unfulfilled_orders` (#263) covers the Orders placed in the same `period` as
`placements`:
`{ period, placed, ended, unfulfilled, rate_percent, causes, groups, exclusions }`.
An Unfulfilled Order ended without its food handed over: cancelled in any
category, or a delivery that ended `not_delivered` without a cancellation.
`ended` is `unfulfilled` plus the delivered Orders; `rate_percent` is
`unfulfilled / ended` as a percent to one decimal, or `null` while no Order
has ended (never 0). The Orders still open are in neither number and are the
one exclusion, `{ reason: "still_open", count }`, so `placed` is `ended` plus
them. `causes` names all six, `0` when none, in this order and with the party
each lies with: `customer_cancelled` (`customer`), `restaurant_rejected` and
`acceptance_timeout` (`restaurant`), `unassigned_timeout`,
`operator_cancelled` and `delivery_failed` (`mtogo`). An Order cancelled after
its delivery ended without handover counts once, under its cancellation
category. `groups` sums the causes per party. One grouped query gives every
number, so they always add up.

`customer_rating` (#263) is #51's platform-wide experience rating for the
last 30 days, the figure `GET /admin/feedback/statistics` returns as
`experience` for its default period:
`{ period: { key: "last_30_days", starts_at, ends_at }, average, count, exclusions: [] }`.
`average` is one decimal, or `null` without ratings. It is `null` for a
Restaurant scope, whose food rating stays on the Ratings page. The `feedback`
flag that once hid it was removed with #255, so it is always shown.

| Status | When                                                                                         |
| ------ | -------------------------------------------------------------------------------------------- |
| `400`  | `restaurant_id` is empty, `range` is not one of the four, or the query has another parameter |
| `401`  | Signed out, or a Customer, Restaurant staff or Delivery agent token                          |
| `404`  | No Restaurant has that `restaurant_id`                                                       |

### GET /admin/earnings and GET /admin/earnings/{month}

**Actor:** MTOGO operator (`user`, session or bearer). What MTOGO earned across
all Restaurants per Copenhagen month (#256). Both routes add up the statement
summaries of the shared read behind
`GET /admin/restaurants/{id}/statements/{month}`, one per Restaurant that
existed in the month (removed Restaurants included), so the figures always
equal the sum of the statements staff see. Nothing is summed from journal rows
and no second calculation exists. Amounts are exact decimal strings, DKK
excluding VAT, as stored.

Each month has `totals` with `commission` (net of reversals), `service_fee`,
`earnings` (commission plus service fee) and `mtogo_funded_food_credits`
(prepared-food compensation MTOGO pays, a cost kept outside earnings).
Adjustments of earlier months stay on each statement and are not part of these
totals. A total any Restaurant's statement withholds is withheld for the month
with the most serious reason (`evidence_missing` before `processing_pending`),
never shown as a partial sum. `earnings` needs both of its components.
`completeness` is the least complete Restaurant's, and `withheld_restaurants`
names every Restaurant whose statement is not complete. `lifecycle` is
`provisional` for the current month and `closed` for earlier months.

`GET /admin/earnings` lists the months, newest first, from the first
Restaurant's creation month to the current one. Query: `limit` (1–24, default 12) and `offset` (default 0). **Success:** `200` with
`{ months, count, limit, offset, timezone, currency_code, amounts_exclude_vat,
verified_at }`. Each item of `months` is
`{ month, lifecycle, completeness, restaurant_count, totals,
withheld_restaurants }`.

`GET /admin/earnings/{month}` returns the month's summary with one page of its
Restaurants. Query: `order` (`earnings`, `commission`, `service_fee`,
`mtogo_funded_food_credits` or `name`, descending with a leading `-`; default
`-earnings`, the most earning first), `q` (part of the name, any case),
`completeness` (comma-separated `complete`, `incomplete`,
`processing_pending`), `limit` (1–100, default 20) and `offset` (default 0). A
withheld amount is never ranked as a number: those Restaurants come last in
either direction, and ties keep name order. **Success:** `200` with
`{ earnings, restaurants, count, limit, offset, timezone, currency_code,
amounts_exclude_vat, verified_at }`. `earnings` is the month's summary as above
and always covers every Restaurant, whatever the query. `restaurants` is the
page, each row `{ restaurant: { id, name }, lifecycle, completeness, totals }`
from that Restaurant's own statement, and `count` is the number of matching
Restaurants.

A closed month is read from the summary each Restaurant's closure stored when
it closed (`finance_closure.summary`), one query for all Restaurants and without
their entries. A Restaurant without one (the current month, whose service fee
is live; an ended month not closed yet; or a closure stored before #256) is
read through the statement read, ten at a time.

```bash
curl "http://localhost:9000/admin/earnings/2026-11?order=-earnings&completeness=incomplete,processing_pending&limit=20" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "earnings": {
    "month": "2026-11",
    "lifecycle": "provisional",
    "completeness": "incomplete",
    "restaurant_count": 2,
    "totals": {
      "commission": { "status": "available", "amount": "34.56" },
      "service_fee": { "status": "unavailable", "reason": "evidence_missing" },
      "earnings": {
        "status": "unavailable",
        "reason": "depends_on_unavailable"
      },
      "mtogo_funded_food_credits": { "status": "available", "amount": "76" }
    },
    "withheld_restaurants": [
      {
        "restaurant": { "id": "rest_01", "name": "Burger Bar" },
        "completeness": "incomplete"
      }
    ]
  },
  "restaurants": ["..."],
  "count": 1,
  "limit": 20,
  "offset": 0,
  "timezone": "Europe/Copenhagen",
  "currency_code": "dkk",
  "amounts_exclude_vat": true,
  "verified_at": "2026-11-26T12:00:00.000Z"
}
```

| Status | When                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `{month}` is not a real `YYYY-MM` month (`earnings_month_invalid`), `limit`/`offset` is outside 1–24 (list) or 1–100 (month) / 0+, or an unknown `order` or `completeness` |
| `401`  | Signed out, or a Customer, Restaurant staff or Delivery agent token                                                                                                        |
| `404`  | `code: "earnings_not_found"`: a future month, or one before any Restaurant existed                                                                                         |

Every statement response (staff and operator) now also carries
`statement.mtogo_funded_food_credits`: the part of `food_credits` MTOGO funds,
withheld exactly when `food_credits` is. Closures stored before #256 derive it
from their stored entries on read.

### GET /admin/agent-bonuses and GET /admin/agent-bonuses/{month}

**Actor:** MTOGO operator (`user`, session or bearer). The Bonus pool per
Copenhagen month and how each Delivery agent's award was reached (#241, spec
[Sustainable agent bonuses](/MTGO/product/agent-bonuses-spec/) §6). Read-only:
there is no route that triggers, re-runs or edits a finalization, and no
salary, payroll, payout or profitability figure. Amounts are exact decimal
strings in DKK; points are exact and never rounded. Agent bonuses have no
Feature flag since #53 was accepted (#283, ADR-0022).

Each month is `{ month, status, cut_off_at, finalized_at, calculated_at,
commission, reversals, compensation, carried_loss_in, balance, pool,
all_points, total_awarded, retained_remainder, carried_loss_out,
evidence_warning }`. A `finalized` month is the stored `BonusMonth` exactly as
finalization recorded it, with its cut-off and actual finalization time (a
late run shows as a later `finalized_at`). A `provisional` month is every month
not yet finalized: from the month after the latest finalized one (or the
first bonus month, the earliest month with a #52 journal fact) to the current
Copenhagen month, which is always shown. It is calculated when read, with
`calculated_at`, through the same `month-facts.ts` and `calculateBonusAwards`
as finalization, so its figures are those of the agent's estimate (#237): once
the previous month is finalized its Carried loss out and the facts recorded
since its cut-off count here. While the month before is itself still
provisional (the 1st to the 7th, a missed run, or before the first month is
finalized), its Carried loss out is not yet this month's Carried loss in, as
in the estimate; finalization, oldest first, carries it. `pool` is `null`
without a positive balance.
`evidence_warning` is the stored #52 warning, or for a provisional month the
evidence incomplete so far, as `{ problems: [{ code, count }] }`, else `null`.

`GET /admin/agent-bonuses` lists months newest first, provisional months
before finalized ones. Query: `limit` (1–24, default 12) and `offset`
(default 0). **Success:** `200` with `{ months, count, limit, offset,
timezone, currency_code }`.

`GET /admin/agent-bonuses/{month}` returns `{ month, agents, timezone,
currency_code }`. Each of `agents` is `{ agent: { id, name }, delivery_count,
points, amount }`, most points first. For a finalized month these are the
stored `BonusAward` rows, DKK 0.00 awards included. For a provisional month
`amount` is each agent's estimate, the figure that agent's Bonus page shows, or
`null` without a pool. `name` is `null` if the agent no longer exists.

```bash
curl "http://localhost:9000/admin/agent-bonuses/2026-10" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

```json
{
  "month": {
    "month": "2026-10",
    "status": "finalized",
    "cut_off_at": "2026-11-08T00:05:00.000Z",
    "finalized_at": "2026-11-08T00:05:01.000Z",
    "calculated_at": null,
    "commission": "1000",
    "reversals": "100",
    "compensation": "400",
    "carried_loss_in": "0",
    "balance": "500",
    "pool": "100",
    "all_points": "159.6",
    "total_awarded": "99.99",
    "retained_remainder": "0.01",
    "carried_loss_out": "0",
    "evidence_warning": null
  },
  "agents": [
    {
      "agent": { "id": "dagent_01", "name": "Demo Agent 1" },
      "delivery_count": 1,
      "points": "83.6",
      "amount": "52.38"
    }
  ],
  "timezone": "Europe/Copenhagen",
  "currency_code": "dkk"
}
```

| Status | When                                                                                                                                                |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `{month}` is not a real `YYYY-MM` month (`agent_bonus_month_invalid`), or `limit`/`offset` is outside 1–24 / 0+, or the query has another parameter |
| `401`  | Signed out, or a Customer, Restaurant staff or Delivery agent token                                                                                 |
| `404`  | `code: "agent_bonus_month_not_found"`: a month neither finalized nor provisional (before the first bonus month, or in the future)                   |

## Partner app: Restaurant staff

`/partner/*` is the namespace for the partner app (ADR-0017). Medusa gives it no
default authentication, CORS or publishable-key check, so each route declares its
actor in `middlewares.ts`. The partner app calls these routes only from its
server side, with the staff member's token as a bearer token; it never uses
Medusa's session cookie.

Restaurant staff use Medusa's own auth routes with the `restaurant_staff` actor
type and the email and password provider. They are not documented again here;
see the [Medusa auth API reference](https://docs.medusajs.com/api/store#auth):

- `POST /auth/restaurant_staff/emailpass` with `email` and `password` returns
  `{ "token": "..." }`, or `401` for a wrong email or password. The token carries
  the staff id only when the login belongs to staff; a login without staff gets
  `401` from every partner route.

### GET /partner/me

Returns the signed-in staff member and their Restaurant. Every partner request
checks that the staff member is still authorized, so a revocation takes effect
on the next request instead of when the token expires.

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only)

```bash
curl http://localhost:9000/partner/me -H "Authorization: Bearer $TOKEN"
```

**Success:** `200` with

```json
{
  "staff": {
    "id": "rstf_01...",
    "name": "Sofie Jensen",
    "email": "sofie@pizzeria.example",
    "status": "authorized",
    "restaurant_id": "res_01..."
  },
  "restaurant": { "id": "res_01...", "name": "Pizzeria Nørrebro" },
  "features": { "opening_hours": false }
}
```

`features` names the backend-owned Feature flags (ADR-0022) whose navigation
the partner app shows, such as `opening_hours`. The Ratings page (#249) has no
flag since #255, and Operations (#264) none since #282, so the partner app
always shows them.

| Status | When                                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| `401`  | No token, an invalid or expired token, an Admin user or Customer token, or a login that never became staff |
| `403`  | `code: "staff_access_revoked"`: the staff member was revoked or no longer exists                           |

For revoked staff the `403` also names the Restaurant whose access ended, so
the partner app can say "Your access to Pizzeria Nørrebro has ended". A token
for staff that no longer exists gets the refusal without `restaurant`.

```json
{
  "code": "staff_access_revoked",
  "type": "forbidden",
  "message": "staff_access_revoked",
  "restaurant": { "name": "Pizzeria Nørrebro" }
}
```

### GET /partner/staff-invitations/{token}

**Actor:** none. The invite link's token is the credential, as in Medusa's admin
invite. Returns what the invitation page shows.

```bash
curl http://localhost:9000/partner/staff-invitations/$INVITE_TOKEN
```

**Success:** `200` with

```json
{
  "invitation": {
    "restaurant": { "name": "Pizzeria Nørrebro" },
    "staff": { "name": "Mette Jensen", "email": "mette@pizzeria.example" }
  }
}
```

| Status | When                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| `400`  | `code: "invitation_invalid"`: the token expired, was replaced by a resend, was used, was cancelled or is unknown |

### POST /partner/staff-invitations/accept

**Actor:** a `restaurant_staff` email and password login that is not staff yet
(bearer token from `POST /auth/restaurant_staff/emailpass/register`). Makes the
invited person authorized staff: the staff id is stored in the login's app
metadata and the invitation is deleted, so the link stops working. Sign in again
afterwards to get a token that carries the staff id.

| Field   | Type   | Required | Rules                             |
| ------- | ------ | -------- | --------------------------------- |
| `token` | string | yes      | The invite link's token, nonempty |

```bash
curl -X POST http://localhost:9000/partner/staff-invitations/accept \
  -H "Authorization: Bearer $REGISTRATION_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "token": "'"$INVITE_TOKEN"'" }'
```

**Success:** `200` with the staff member and Restaurant as in `GET /partner/me`.

| Status | When                                                                                                                             |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `code: "invitation_invalid"`: as above, the login's email is not the invited email (case ignored), or the login is already staff |
| `400`  | Missing or empty `token`, or an unknown field                                                                                    |
| `401`  | No token, or a token for another actor type                                                                                      |

### GET /partner/restaurants/{id}

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Returns the
staff member's own Restaurant, read-only, for the Overview.

```bash
curl http://localhost:9000/partner/restaurants/$RESTAURANT_ID \
  -H "Authorization: Bearer $TOKEN"
```

**Success:** `200` with

```json
{
  "restaurant": {
    "id": "res_01...",
    "name": "Pizzeria Nørrebro",
    "address_street": "Nørrebrogade 1",
    "address_postal_code": "2200",
    "address_city": "København N",
    "contact_phone": "+45 12 34 56 78",
    "contact_email": "kontakt@pizzeria.example",
    "delivery_area": [{ "postal_code": "2200", "name": "København N" }],
    "is_active": false,
    "is_open": false,
    "receiving_new_orders": false,
    "reason": "restaurant_inactive"
  }
}
```

With the `opening_hours` flag on and opening hours set, the Restaurant also
has `next_change`, the next change the hours will make to it (#275): the next
closing while it is open, or the next opening while it is active and closed,
for example `"next_change": { "kind": "closed", "at": "2026-12-01T21:00:00.000Z" }`.
An inactive Restaurant, one without hours or the flag off gives no field.

| Status | When                                                                                       |
| ------ | ------------------------------------------------------------------------------------------ |
| `401`  | As for `GET /partner/me`                                                                   |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                   |
| `404`  | `code: "restaurant_not_found"`: another Restaurant or an unknown one, answered identically |

### GET /partner/restaurants/{id}/feedback/statistics

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only) of that
very Restaurant. The Restaurant's own food rating for a period (#249), the
figures operators see for it on the Feedback page. Only the food rating: agent and experience ratings, agents and Customers are
never returned (ADR-0008, ADR-0010).

```bash
curl "http://localhost:9000/partner/restaurants/$RESTAURANT_ID/feedback/statistics?period=last_30_days" \
  -H "Authorization: Bearer $TOKEN"
```

Query: `period`, as for `GET /admin/feedback/statistics`:
`last_30_days` (default), `previous_month`, `last_12_months` (the period of the public food rating, #284) or `all_time`.

```json
{
  "period": {
    "key": "last_30_days",
    "from": "2026-10-27T12:00:00.000Z",
    "to": "2026-11-26T12:00:00.000Z"
  },
  "food": {
    "average": 4.5,
    "count": 2,
    "distribution": { "1": 0, "2": 0, "3": 0, "4": 1, "5": 1 },
    "delivered_orders": 3
  }
}
```

Orders count by handover time. `delivered_orders` includes unrated Orders;
`average` is `null` when the period has no Feedback, never `0`.

| Status | When                                                              |
| ------ | ----------------------------------------------------------------- |
| `400`  | Unknown `period`                                                  |
| `401`  | As for `GET /partner/me`; also Customer and Delivery agent tokens |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`          |
| `404`  | `code: "restaurant_not_found"` for another Restaurant             |

### GET /partner/restaurants/{id}/operations

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only) of that
very Restaurant, also after it is deactivated. The Restaurant's own
operations (#264). The default-off Feature flag that hid it was removed
after #54 was accepted (#282, ADR-0022).

```bash
curl "http://localhost:9000/partner/restaurants/$RESTAURANT_ID/operations?range=12_weeks" \
  -H "Authorization: Bearer $TOKEN"
```

Query (#268): `range`, optional, exactly as for `GET /admin/operations`:
`7_days` (the default), `30_days`, `12_weeks` or `12_months`. It sets the
complete Copenhagen periods `placements_per_day` and `times_per_day` look
back over; the last 24 hours keep comparing with the previous seven days.
An operator choosing the Restaurant and the same range sees the same counts
and averages.

`readRestaurantOperationsWorkflow` authorizes the staff member as the
statements routes do, reads the figures from the same functions as
`GET /admin/operations` for `{ type: "restaurant", restaurant_id }` and
the server's time, and keeps an allow-list of measures
(`staffOperations`; operator-only figures are not calculated, #330): `as_of`, `scope`, `open_orders`, `placements`,
`orders_per_hour`, `placements_per_day`, `busy_hours`, `processing_time`,
`times_per_day` (its `range`, `unit`, `period`, `processing_time` and each
period without its `delivery_transit_time`, over the chosen range) and `unfulfilled_orders`, each exactly as `GET /admin/operations`
describes it. Full refunds, attention items, unassigned deliveries,
Delivery transit time and the Customer rating are never returned; a measure
the read gains later stays out until the allow-list names it.

| Status | When                                                                      |
| ------ | ------------------------------------------------------------------------- |
| `400`  | An empty or unknown `range`                                               |
| `401`  | As for `GET /partner/me`; also Customer and Delivery agent tokens         |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                  |
| `404`  | `code: "restaurant_not_found"` for another Restaurant; or the flag is off |

### GET /partner/restaurants/{id}/statements and GET /partner/restaurants/{id}/statements/{month}

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only) of that
very Restaurant, also after the Restaurant is deactivated. Read-only monthly
statements (#227, #228, spec #52 §6, §8, §10): Copenhagen calendar months in DKK
excluding VAT. Reading never books, recognizes or closes anything.

```bash
curl "http://localhost:9000/partner/restaurants/$RESTAURANT_ID/statements/2026-11?limit=20&offset=0" \
  -H "Authorization: Bearer $TOKEN"
```

Query: `limit` (1-50, default 20) and `offset` (default 0). `{month}` is a real
`YYYY-MM` month from the Restaurant's creation month to the current Copenhagen
month. The list route returns the month summaries newest first as
`{ restaurant, statements, count, limit, offset, verified_at }`; each summary
is the header below without entries.

```json
{
  "statement": {
    "restaurant": { "id": "res_...", "name": "Pizzeria Nørrebro" },
    "month": "2026-11",
    "timezone": "Europe/Copenhagen",
    "period": {
      "starts_at": "2026-10-31T23:00:00.000Z",
      "ends_at": "2026-11-30T23:00:00.000Z"
    },
    "lifecycle": "provisional",
    "completeness": "complete",
    "totals": {
      "food_credits": { "status": "available", "amount": "76" },
      "commission": { "status": "available", "amount": "4.56" },
      "service_fee": { "status": "available", "amount": "3.33" },
      "adjustments": { "status": "available", "amount": "0" },
      "balance": { "status": "available", "amount": "68.11" }
    },
    "problems": [],
    "adjusted_later": [],
    "currency_code": "dkk",
    "amounts_exclude_vat": true,
    "service_fee_evidence": {
      "status": "verified",
      "month": "2026-11",
      "terms_version": "common_mvp_v1",
      "policy_amount": "100",
      "month_day_count": 30,
      "counted_through": "2026-11-25",
      "active_dates": ["2026-11-25"],
      "active_date_count": 1,
      "unknown_dates": [],
      "amount": "3.33",
      "accrual": {
        "status": "accrued",
        "amount": "3.33",
        "accrued_at": "2026-11-25T08:30:00.000Z"
      }
    },
    "outcomes_without_entitlement": [
      { "outcome": "restaurant_rejected", "count": 1 }
    ],
    "verified_at": "2026-11-24T19:00:00.000Z"
  },
  "entries": [
    {
      "id": "fjrnl_...",
      "kind": "delivered_order",
      "source": { "kind": "order_delivered", "id": "order_..." },
      "order": { "id": "order_...", "display_id": 1042 },
      "outcome": "delivered",
      "occurred_at": "2026-11-24T18:52:10.000Z",
      "original_month": "2026-11",
      "posted_at": "2026-11-24T18:52:10.120Z",
      "posting_month": "2026-11",
      "amounts": { "food_credit": "76", "commission": "4.56", "net": "71.44" },
      "funded_by": "customer",
      "calculation": {
        "terms_version": "common_mvp_v1",
        "vat_rate": "0.25",
        "food_value_including_vat": "95",
        "food_value_excluding_vat": "76",
        "commission_tiers": ["..."],
        "lines": ["..."]
      },
      "original_statement": null
    },
    {
      "id": "fjrnl_...",
      "kind": "prepared_food_compensation",
      "source": { "kind": "prepared_food_credit", "id": "fcred_..." },
      "order": { "id": "order_...", "display_id": 1043 },
      "outcome": "unassigned_timeout",
      "occurred_at": "2026-11-24T18:35:00.000Z",
      "original_month": "2026-11",
      "posted_at": "2026-11-24T18:35:04.300Z",
      "posting_month": "2026-11",
      "amounts": { "food_credit": "76", "commission": "0", "net": "76" },
      "funded_by": "mtogo",
      "calculation": {
        "food_credit_id": "fcred_...",
        "cancellation_category": "unassigned_timeout",
        "cancelled_at": "2026-11-24T18:35:04.000Z",
        "claim_deadline": "2026-11-24T18:35:00.000Z",
        "preparation_started_at": "2026-11-24T18:12:00.000Z",
        "ready_at": "2026-11-24T18:25:00.000Z",
        "food_value_excluding_vat": "76",
        "commission": "0"
      },
      "original_statement": null
    }
  ],
  "count": 2,
  "limit": 20,
  "offset": 0
}
```

- **Unsuccessful Orders (#229).** An existing prepared-food credit (unassigned
  timeout or operator cancellation after preparation started) is one
  `prepared_food_compensation` entry referencing that credit
  (`source.kind: prepared_food_credit`): its full food value excluding VAT,
  `funded_by: mtogo`, commission `"0"`. `occurred_at` is the qualifying moment
  (the unassigned claim deadline, or the operator's cancellation), kept apart
  from `posted_at`. A pending, failed or retried Customer refund never removes
  or repeats it. Rejection, acceptance timeout, Customer cancellation and
  cancellation before preparation book nothing; the detail route counts them
  by `outcome` in `outcomes_without_entitlement` for the month they occurred.
- **Operator cancellations (#233).** An MTOGO operator's **Cancel with full refund**
  (`POST /admin/orders/{id}/operator-cancel`, #199) has the outcome
  `operator_cancelled`. After preparation started it is the one
  `prepared_food_compensation` entry described above; its `calculation`
  carries `cancelled_at` (the operator's action, which is also `occurred_at`)
  and no `claim_deadline`: the receipt records the accepted work's unassigned
  deadline, but it is not this outcome's moment, so statements leave it out.
  Before preparation it books nothing and counts as `operator_cancelled` in
  `outcomes_without_entitlement`. The operator's reason
  is never part of a statement. A repeated request, a failed Customer refund
  and its retry keep the one recognition. The Admin statement routes return
  exactly the same entries.
- **Totals are whole-month** on every page and sum the booked amounts; amounts
  are exact decimal strings. Entries sort by `posted_at` then `id`, newest first.
  Commission is a charge, shown as a positive amount the balance deducts.
- **Monthly balance** is food credits minus commission minus service fee plus
  adjustments, all excluding VAT, with no earlier balance carried in and no
  payout implied. It can be negative, for example an active month without
  Orders.
- **Service fee (#228)** is `policy_amount` (DKK 100) times
  `active_date_count` divided by `month_day_count`, rounded once for the month.
  `active_dates` are the distinct Copenhagen dates the Restaurant was active at
  any time, from recorded activation and deactivation only: opening and closing
  do not change them, and a deactivation exactly at midnight does not make the
  new date active. The current month counts dates up to and including today
  (`counted_through`), never future ones. `status` is `evidence_missing`, with
  `unknown_dates` and `amount: null`, when the history cannot establish every
  date, such as a Restaurant active today without a recorded activation.
  Today's flag is not proof of earlier dates. `accrual.status` says whether the
  month's one stored obligation holds exactly these dates (`accrued`), is still
  owed them (`accrual_pending`, accrued again within a minute) or cannot be
  known (`evidence_missing`). A month without an active date is a verified
  zero.
- **`days`** (detail route only, #228) lists every date of the month, oldest
  first: `{ date, participation, orders, food_credit, commission, net }`.
  `participation` is `active`, `inactive`, `unknown` or `not_reached` (after
  today), as the fee counts it. The amounts sum the entries booked on that
  Copenhagen date; they describe booked entries, which stay readable while a
  monthly total is withheld, and never replace one.
- **Adjustments** (#230) sum the signed net of entries whose original month
  precedes their posting month: food credit minus commission minus any fee
  difference. Those components are excluded from ordinary totals. A delayed
  credit of `"600"` and commission of `"30"` therefore contributes `"570"`
  once. `original_statement: { "month": "2026-11" }` links the old statement.
  Service-fee differences use `kind: "service_fee_difference"`, a separate
  `amounts.service_fee`, and calculation evidence with the independently rounded
  target, amounts already recognized and verified difference. Unknown older
  evidence withholds adjustments as `evidence_missing`; known owed processing
  withholds them as `processing_pending`.
- **An unknown amount is never zero.** A total is `unavailable` with a
  `reason`: `evidence_missing`, `processing_pending`, `not_yet_supported`
  (reserved for a component a release does not calculate) or
  `depends_on_unavailable` (the balance). An ended month is `closed` from the
  Copenhagen boundary on: nothing posts into it afterwards, and later
  processing belongs to the current month. Closing is not verification: an
  ended month with an unrecognized handover keeps that handover's problem and
  withholds its delivered totals. While any component is unavailable, the
  balance is too.
- **`adjusted_later`** (#334) lists the month's own sources an ended month
  was still waiting for at its cutoff that finance has accounted for since, by
  the month carrying them and their `kind` (`order_delivered`,
  `prepared_food_credit` or `order_cancelled`):
  `[{ "posting_month": "2026-12", "kind": "order_delivered", "count": 1, "sources": [{ "kind": "order_delivered", "id": "order_..." }] }]`.
  A cancellation without prepared food is recorded there with no amount.
  They no longer withhold the ended month's booked totals, which keep the
  amounts fixed at the boundary; the adjustment counts once, in the posting
  month. A receipt's posting month carries it, or for a handover accounted for
  by a finance problem, the month the problem was detected, where it shows as
  `earlier_month_evidence_missing`. Empty for the current month and for a
  source still unaccounted, which keeps its pending problem.
- **`completeness`** is `incomplete` when evidence is missing,
  `processing_pending` when known processing is still owed, and `complete` only
  when every total is available.
- **`problems`** lists, with counts and identified sources:
  `missing_financial_basis` (a delivered Order without a preserved purchase
  basis), `conflicting_recognition` (a repeat recognition that disagrees with
  what was booked; the booked amount is kept), `recognition_pending` (a
  handover of the statement's month not booked yet; in an ended month it waits
  for the later adjustment work), `earlier_month_processing_pending` (on the
  current month: handovers and prepared-food credits of ended months, left for
  the later adjustment work rather than backdated), `prepared_food_credit_pending` (source
  `prepared_food_credit`: an existing credit of the month not booked yet; it
  withholds food credits only), `cancellation_processing_pending` (source
  `order_cancelled`: a cancellation without prepared food not yet recorded as
  processed; it withholds no total), `missing_outcome_evidence` (a
  cancellation whose recorded facts do not establish its outcome or credit;
  food credits are withheld), `responsibility_unknown` (source
  `delivery_failed`: a delivery that ended as failed with no supported
  responsibility outcome; no credit is inferred and food credits are
  withheld), `participation_evidence_missing` (source
  `restaurant_participation`: the month's active dates cannot be established,
  so fee and balance are withheld while food credits stay readable),
  `service_fee_accrual_pending` (the obligation has not accrued every active
  date yet) and `earlier_month_service_fee_pending` (on the current month:
  ended months, source `service_fee_month`, whose fee never fully accrued; the
  verified difference arrives later as an adjustment, never by rewriting the
  ended month). `earlier_month_evidence_missing` identifies missing older
  source or participation evidence that withholds current adjustments.

Closed responses use one immutable closure per Restaurant/month. Its
verification time is the Copenhagen boundary; journal membership, fee evidence,
whole-month totals or unavailability and warnings remain fixed. Delayed
materialization uses that boundary's exclusive posting cutoff. GET requests
never close or recognize anything.

| Status | When                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `code: "statement_month_invalid"`, or `limit`/`offset` out of range                                                        |
| `401`  | As for `GET /partner/me`; Customer and Delivery agent tokens included                                                      |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                                                   |
| `404`  | Another Restaurant (`restaurant_not_found`); `statement_not_found` for a future month or one before the Restaurant existed |

### GET /partner/orders

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Returns one
page of the staff member's own Restaurant's paid Orders (#140). The Restaurant
comes from the staff record, never from the request. Ownership is the
Restaurant recorded at placement, so a closed or deactivated Restaurant's staff
still see its existing Orders.

| Query                   | Values                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------- |
| `view`                  | `awaiting` (default), `active` or `history`                                                          |
| `limit`                 | 1 to 50, default 20                                                                                  |
| `offset`                | 0 or more, default 0                                                                                 |
| `q`                     | Optional Order number, `42` or `#42` (up to 9 digits)                                                |
| `placed_from`           | Optional ISO time with offset; paid placement at or after it                                         |
| `placed_to`             | Optional ISO time with offset; paid placement before it (exclusive), and after `placed_from`         |
| `cancellation_category` | Optional `restaurant_rejected`, `acceptance_timeout`, `customer_cancelled` or `unassigned_timeout`   |
| `delivery_outcome`      | Optional `delivered` or `not_delivered`; Orders whose delivery ended that way and were not cancelled |

The filters combine and narrow the view; `count` is the filtered total, so
pagination follows the filter. A number is matched only among the staff
member's own Restaurant's Orders, so another Restaurant's Order with that
number is never found. Legacy Orders without a recorded placement never match a
placement window. Anything else is refused with `400`.

| View       | Orders                                                                | Order                                                                                                                         |
| ---------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `awaiting` | `awaiting_acceptance`                                                 | Earliest `acceptance_deadline` first, then `id`; no deadline (legacy) last                                                    |
| `active`   | `accepted`, `preparing` or `ready`, and the delivery has not ended    | As soon as possible Orders by oldest `placed_at`, then Scheduled Orders by earliest `requested_delivery_at` (#302), then `id` |
| `history`  | `cancelled`, or the delivery ended (delivered or not delivered, #204) | Newest `placed_at` first, then `id`                                                                                           |

```bash
curl "http://localhost:9000/partner/orders?view=awaiting&limit=20" \
  -H "Authorization: Bearer $TOKEN"
```

**Success:** `200` with

```json
{
  "orders": [
    {
      "id": "order_01...",
      "display_id": 42,
      "state": "awaiting_acceptance",
      "placed_at": "2026-11-18T12:00:00.000Z",
      "acceptance_deadline": "2026-11-18T12:05:00.000Z",
      "acceptance_window": "open",
      "requested_delivery_at": null,
      "accepted_at": null,
      "preparation_started_at": null,
      "ready_at": null,
      "available_actions": ["accept", "reject"],
      "currency_code": "dkk",
      "total_including_vat": 218,
      "items": [
        {
          "id": "ordli_01...",
          "name": "Margherita",
          "quantity": 2,
          "unit_price_including_vat": 109,
          "total_including_vat": 218,
          "purchased": {
            "status": "preserved",
            "name": { "da": "Margherita", "en": "Margherita" },
            "allergens": {
              "status": "supplied",
              "contains": [
                {
                  "number": 1,
                  "code": "cereals",
                  "name": {
                    "da": "Korn, der indeholder gluten",
                    "en": "Cereals containing gluten"
                  },
                  "details": [
                    {
                      "code": "wheat",
                      "name": { "da": "Hvede", "en": "Wheat" }
                    }
                  ]
                }
              ],
              "may_contain": [],
              "none_declared": false
            },
            "labels": [
              {
                "code": "halal",
                "name": { "da": "Halal", "en": "Halal" },
                "description": {
                  "da": "Restaurantens egen angivelse af halal. MTOGO certificerer ikke maden.",
                  "en": "Halal as declared by the Restaurant. MTOGO does not certify the food."
                },
                "state": "unknown"
              }
            ]
          }
        }
      ]
    }
  ],
  "count": 1,
  "offset": 0,
  "limit": 20,
  "server_time": "2026-11-18T12:01:00.000Z"
}
```

`acceptance_window` is the backend's decision at `server_time`: `open` before
the deadline, `elapsed` at or after it, and `unavailable` when the Order has no
recorded placement time (placed before #140) or is no longer awaiting
acceptance. It is a display fact only: reading never accepts, cancels or
expires an Order. `requested_delivery_at` is when the Customer wants a
Scheduled Order delivered, fixed at placement, and `null` for an as soon as
possible Order (#302). It is for staff to plan by, not a preparation deadline:
every Order, scheduled or not, must still be accepted within five minutes,
and no action waits for it. `accepted_at`, `preparation_started_at` and `ready_at` are the
recorded milestone times, `null` until recorded; the actors stay in the record.
`available_actions` lists what staff may do at `server_time`: `["accept",
"reject"]` while awaiting and the window is open, `["start_preparation"]` once
accepted, `["ready"]` while preparing, otherwise `[]`. The action routes decide
again when they receive the request. `delivery` is `null` until the agent
collects the food or the delivery ends, then `{ "picked_up_at": "..." | null,
"outcome": "delivered" | "not_delivered" | null, "ended_at": "..." | null }`.
`picked_up_at` is the agent's pickup time (#254); the agent's name and
position are never included (ADR-0008). `outcome` and `ended_at` stay `null`
until the delivery ends (#204): the handover, or a delivery that ended without
it (cancelled or failed), at the delivery's own terminal time. `state` stays
`ready`, the kitchen's last step. A cancelled Order keeps its `cancellation`
as the reason it ended, and the `delivery_outcome` filter leaves it out. Amounts include VAT, as menu prices do (ADR-0012). Item
`name`, quantities and prices are Medusa's purchase snapshot (`name` is the
retained English title).

`purchased` holds the kitchen facts frozen when the Customer's basket passed
its last review before payment (#141); later menu edits, removals and
declaration changes never alter them. Both languages are returned, and the
partner app shows the staff member's language, not the Customer's Order
language. `allergens` is `{ "status": "unknown" }` when the Restaurant gave no
declaration, which is different from a `supplied` declaration with
`none_declared: true`. Only `none_declared: true` means allergen-free: the
partner app shows a `supplied` declaration with empty lists but no
`none_declared` as unknown, never as safe. Allergens keep their Annex II `number`
and `code` and any specific types (`details`); each food label keeps its
`code`, names and description and is `yes`, `no` or `unknown`. An Order placed before these facts were
recorded, or whose stored entry for that line is damaged, has
`{ "status": "unavailable" }`: nothing is filled in from today's menu, and
the Order's other well-formed lines keep their facts. The response carries no Customer account or contact details.

| Status | When                                                         |
| ------ | ------------------------------------------------------------ |
| `400`  | An unknown `view`, a `limit` above 50 or a negative `offset` |
| `401`  | As for `GET /partner/me`                                     |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`     |

### GET /partner/orders/{id}

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). One Order of
the staff member's own Restaurant, `{ "order": { ... }, "server_time": "..." }`
with the same Order fields as the list, including `available_actions`.

| Status | When                                                                                                  |
| ------ | ----------------------------------------------------------------------------------------------------- |
| `401`  | As for `GET /partner/me`                                                                              |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                              |
| `404`  | `code: "order_not_found"`: another Restaurant's Order, an unpaid or unknown one, answered identically |

**Financial basis (#226).** The Order carries a read-only `financial_basis`, the purchase facts frozen at paid
placement. Only this detail route carries it, not the list or
the stream. Amounts are exact decimal strings in the Order's currency.

**Food rating (#249).** The Order also carries `food_rating`: the
Customer's 1 to 5 food rating once the Order was delivered and rated, and
`null` otherwise. It is read through the read-only
`order-feedback` link; the agent and experience ratings are never returned.
Only this detail route carries it.

```json
{
  "status": "preserved",
  "restaurant_id": "res_...",
  "placed_at": "2026-11-24T18:30:00.000Z",
  "currency_code": "dkk",
  "order_version": 1,
  "terms": {
    "terms_version": "common_mvp_v1",
    "agreement_id": "cta_...",
    "agreed_at": "2026-11-01T09:00:00.000Z",
    "prices_include_vat": true,
    "vat_rate": "0.25",
    "commission_tiers": [
      { "from_amount": "0", "to_amount": "100", "rate_percent": "6" },
      { "from_amount": "100", "to_amount": "500", "rate_percent": "5" },
      { "from_amount": "500", "to_amount": "1000", "rate_percent": "4" },
      { "from_amount": "1000", "to_amount": null, "rate_percent": "3" }
    ],
    "monthly_service_fee": { "amount": "100", "currency_code": "dkk" }
  },
  "lines": [
    {
      "line_item_id": "ordli_...",
      "variant_id": "variant_...",
      "quantity": "2",
      "unit_price_including_vat": "50.31",
      "total_including_vat": "100.62"
    }
  ],
  "food_value_including_vat": "100.62",
  "food_value_excluding_vat": "80.496"
}
```

`food_value_excluding_vat` is exact (the value including VAT divided by
`1 + vat_rate`) and unrounded: rounding belongs to an amount a later
statement books. The basis states terms, never earned commission. An Order
placed before #226, or whose facts are incomplete, returns
`{ "status": "unavailable" }`; nothing is rebuilt from today's menu or terms.

### POST /partner/orders/{id}/accept

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Accepts an
awaiting Order of the staff member's own Restaurant (#142, spec #47 stories 9,
10, 12-14). The body is empty (`{}`). Any field, such as a time or an actor, is
refused with `400`. The time is the server's when it decides, and the actor is
the authenticated staff member.

```bash
curl -X POST http://localhost:9000/partner/orders/$ORDER_ID/accept \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'
```

The workflow checks the staff record, takes the Order's lock
(`order-operation:{order_id}`), reads the record again and decides with
the current server time. It writes `state: accepted`, `accepted_at`,
`accepted_by` (the staff id) and `revision + 1` in one update that only matches
the revision it read. Acceptance is allowed strictly before
`acceptance_deadline`. An Order placed at 18:00:00 cannot be accepted at
18:05:00, whatever the browser's clock or a later background job. Acceptance
starts no preparation, assigns no Delivery agent, creates no pickup milestone
and leaves the native Order `pending`. A closed or deactivated Restaurant's
staff can still accept its existing paid Orders.

**Success:** `200` with `{ "order": { ... }, "server_time": "..." }`, the Order
as `GET /partner/orders/{id}` returns it. A repeated or competing acceptance
of an Order that is already accepted (or further along) also returns `200`
with the original `accepted_at` and actor. The milestone is never recorded
twice.

| Status | When                                                                                                         |
| ------ | ------------------------------------------------------------------------------------------------------------ |
| `400`  | A non-empty body (`invalid_data`)                                                                            |
| `401`  | As for `GET /partner/me`                                                                                     |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                                     |
| `404`  | `code: "order_not_found"`: another Restaurant's Order or an unknown one, answered identically                |
| `400`  | `code: "acceptance_window_elapsed"`: at or after the deadline                                                |
| `400`  | `code: "acceptance_timing_unavailable"`: a legacy Order without a recorded deadline; none is invented        |
| `400`  | `code: "order_not_awaiting_acceptance"`: the Order is cancelled                                              |
| `409`  | `code: "order_changed"`: the record changed between the guarded read and the write; read the Order and retry |

The `400` refusals come from the Order's current state (`not_allowed`), and the
`409` from a concurrent change (`conflict`), as the coding standard maps them.
Each also carries `order` and `server_time`, the Order as it is now, so the
screen can show the current outcome.

### GET /partner/orders/stream

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). The kitchen
feed (#148): a Server-Sent Events stream of small invalidation hints for the
staff member's own Restaurant. It carries no Order details; on a hint, staff
reread `GET /partner/orders` or `GET /partner/orders/{id}`. Hints are not proof
of anything: the durable records stay authoritative, and the partner app also
reloads on connect, on focus and every minute.

Access is checked before the stream opens, so a refusal is an ordinary JSON
error response. Once open, the response is `200` with
`Content-Type: text/event-stream` and `Cache-Control: no-cache, no-transform`
(proxies such as Caddy then neither compress nor buffer it).

| Event       | Data                                                      | When                                                                                  |
| ----------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `ready`     | `{ "server_time": "..." }`                                | Once, when the feed opens; the screen then rereads its Orders                         |
| `orders`    | `{ "orders": [{ "id": "order_...", "revision": 2 }] }`    | A paid Order was placed, or a persisted operational change raised an Order's revision |
| `heartbeat` | `{ "server_time": "..." }`                                | After the first read once open, then after 15 seconds without another event           |
| `ended`     | `{ "code": "staff_access_revoked" \| "session_expired" }` | Access was revoked or the token expired; the stream then closes                       |

The first heartbeat (or hint) proves that a read after `ready` went through,
so the partner app shows "Live" only then. Every second the feed rechecks the
staff record and the token's expiry (kept by the `recordSessionExpiry`
middleware in `src/api/session-expiry.ts`), then
reads the Restaurant's records changed in the last 30 seconds (at most 200,
indexed on `restaurant_id, updated_at`). Each Order revision is announced once
per connection. More than 200 changes in 30 seconds, or server and worker
clocks more than 30 seconds apart, can drop a hint; the partner app's
reconciliation every minute covers that. Because it reads durable records, writes from the Medusa
server and from a separate worker process both appear, without pub/sub. A
failed read closes the stream without `ended`, so the client reconnects or
falls back to polling. Closing the connection stops the reads. On `SIGTERM`
or `SIGINT` every open feed closes (without `ended`): Medusa's graceful
shutdown waits for open connections, so otherwise a deploy would hang while
the old process kept streaming and refusing every other request. Screens
reconnect to the new process.

```bash
curl -N http://localhost:9000/partner/orders/stream \
  -H "Authorization: Bearer <token>"
```

| Status | When                                                            |
| ------ | --------------------------------------------------------------- |
| `401`  | As for `GET /partner/me`                                        |
| `403`  | `code: "staff_access_revoked"`: revoked before the stream opens |

### GET /partner/deliveries/stream

**Actor:** Delivery agent (`delivery_agent`, bearer token only). The agent feed
(#165): a Server-Sent Events stream of invalidation hints for the
authenticated agent's own available and current work. A hint names a scope,
never a delivery, Customer or location, so nothing private can leak through
it. On a hint the phone rereads `GET /partner/delivery-agent/available` or
`GET /partner/delivery-agent/current`. A hint is never proof of a claim or a
milestone: the durable records stay authoritative, and the partner app also
reconciles on connect, reconnect, focus, returning from a call or screen lock,
and every minute.

Access is checked before the stream opens, so a refusal is an ordinary JSON
error response. Headers and the `ready`, `heartbeat` and shutdown behavior are
those of `GET /partner/orders/stream`.

| Event        | Data                                                               | When                                                                        |
| ------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `ready`      | `{ "server_time": "..." }`                                         | Once, when the feed opens; the screen then rereads                          |
| `deliveries` | `{ "scopes": ["available" \| "current"] }`                         | A projection's durable facts changed since this connection last looked      |
| `heartbeat`  | `{ "server_time": "..." }`                                         | After the first read once open, then after 15 seconds without another event |
| `ended`      | `{ "code": "delivery_agent_access_revoked" \| "session_expired" }` | Access was revoked or the token expired; the stream then closes             |

Every two seconds the feed rechecks the agent's authorization (revocation
ends it before another hint) and the token's expiry, then fingerprints two
projections from durable records: the unassigned, unexpired, active-Order
released work in the agent's approved areas (first 50, by oldest Release time, with each
preparation state) and the agent's active delivery (milestones, contact
attempts, raised attention and the Order's state). A changed fingerprint is
announced once per connection. An area change therefore narrows or widens what
is announced at once, while assigned work stays announced to its responsible
agent. Because it reads durable records, writes from the Medusa server and a
separate worker both appear, without pub/sub. A failed read closes the stream
without `ended`, so the client reconnects or falls back to polling. Closing the
connection stops the reads.

```bash
curl -N http://localhost:9000/partner/deliveries/stream \
  -H "Authorization: Bearer <token>"
```

| Status | When                                                                     |
| ------ | ------------------------------------------------------------------------ |
| `401`  | No or an invalid token                                                   |
| `403`  | `code: "delivery_agent_access_revoked"`: revoked before the stream opens |

### POST /partner/orders/{id}/start-preparation and POST /partner/orders/{id}/ready

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Records a
kitchen milestone on the staff member's own Restaurant's Order (#146, spec #47
stories 15-18): `start-preparation` on an `accepted` Order, `ready` on a
`preparing` Order. The body is empty (`{}`); any field, such as a time or an
actor, is refused with `400`.

```bash
curl -X POST http://localhost:9000/partner/orders/$ORDER_ID/start-preparation \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'
curl -X POST http://localhost:9000/partner/orders/$ORDER_ID/ready \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}'
```

Both use the same guarded transition as acceptance: staff check, the Order's
lock, a fresh read and one update guarded by the revision and state it read.
`start-preparation` writes `state: preparing`, `preparation_started_at`,
`preparation_started_by` and `revision + 1`; `ready` writes `state: ready`,
`ready_at`, `ready_by` and `revision + 1`. Acceptance never starts preparation,
and readiness never fills in a missing preparation start. Neither waits for or
creates a Delivery agent assignment, and readiness records no pickup, delivery
or native Order completion (the native Order stays `pending` and unfulfilled).
A closed or deactivated Restaurant's staff can still progress its existing paid
Orders. Staff cannot undo a milestone or reject an accepted Order; inability to
fulfil goes to an MTOGO operator with the Order reference (#49). The new
revision of each milestone is announced on the kitchen feed (#148).

**Success:** `200` with `{ "order": { ... }, "server_time": "..." }`, as
`GET /partner/orders/{id}` returns it. A repeated or competing request for a
milestone that is already recorded (or an Order already further along) also
returns `200` with the first recorded time and actor; nothing is recorded twice.

| Status | When                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------- |
| `400`  | A non-empty body (`invalid_data`)                                                                 |
| `401`  | As for `GET /partner/me`                                                                          |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                          |
| `404`  | `code: "order_not_found"`: another Restaurant's Order or an unknown one, answered identically     |
| `400`  | `code: "order_not_accepted"`: the Order still awaits acceptance                                   |
| `400`  | `code: "preparation_not_started"`: `ready` on an accepted Order whose preparation has not started |
| `400`  | `code: "order_cancelled"`: the Order is cancelled                                                 |
| `409`  | `code: "order_changed"`: as for acceptance                                                        |

Refusals carry `order` and `server_time` as for acceptance.

### POST /partner/orders/{id}/reject

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Rejects an
awaiting Order of the staff member's own Restaurant, cancels it and attempts
its full refund (#143, spec #47 stories 11, 13, 14, 32, 33). The body is `{}`
or `{ "reason": "..." }`. The reason is optional, at most 1000 characters
(the shared reason bound, as for Restaurant deactivation), stored trimmed and
without control characters; a blank one counts as none. Any other field, such
as an actor, time or amount, is refused with `400`.

```bash
curl -X POST http://localhost:9000/partner/orders/$ORDER_ID/reject \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"reason":"The oven is broken"}'
```

Under the Order's lock the workflow re-reads the record and decides with the
server's time. Before the deadline it records `cancellation_category:
restaurant_rejected`, `cancelled_by` (the staff id) and the reason. At or after
the deadline the same request records the timeout outcome instead
(`acceptance_timeout`, `cancelled_by: "system"`, no reason). In the same
transaction it creates the Order's one `RefundObligation` (captured minus
already refunded, with a stable idempotency key), so both are committed before
the provider is contacted.

After the lock, the refund is attempted through Medusa's
`refundPaymentWorkflow` with that amount and key, and the obligation records
`pending`, `failed` or `succeeded`. Success is claimed only from the persisted
refund row. Native cancellation then runs Medusa's own core steps: reservations
released, uncaptured payments cancelled, the payment collection marked
`canceled`, `order.canceled` emitted and the Order `canceled`. Medusa's
`cancelOrderWorkflow` is not used, because it refunds without our key before
it cancels. A provider failure, or an interrupted native step, never
reactivates the Order. The obligation stays `failed` (owed) for operator
handling (#49). Only the request that cancelled settles: a repeated or
competing rejection returns the recorded cancellation and refund without
retrying the refund or emitting events again.

**Success:** `200` with `{ "order": { ... }, "server_time": "..." }`, the Order
as `GET /partner/orders/{id}` returns it, now with:

```json
{
  "state": "cancelled",
  "available_actions": [],
  "cancellation": {
    "category": "restaurant_rejected",
    "cancelled_at": "2026-11-18T12:02:10.000Z",
    "effective_at": "2026-11-18T12:02:10.000Z",
    "note": "The oven is broken"
  },
  "refund": {
    "status": "succeeded",
    "amount_including_vat": 190,
    "currency_code": "dkk",
    "last_attempted_at": "2026-11-18T12:02:10.000Z",
    "succeeded_at": "2026-11-18T12:02:11.000Z"
  }
}
```

`cancellation` and `refund` are `null` until the Order is cancelled, on every
partner Order read. `note` is shown to the Restaurant's own staff only.
`effective_at` is the acceptance deadline for an `acceptance_timeout`,
acceptance plus thirty minutes for an `unassigned_timeout` (#162) and
`cancelled_at` otherwise; `cancelled_at` is always the processing time (#144).
`food_credit` (#162) is `null` unless the Order owes the Restaurant a
prepared-food credit: `{ amount_excluding_vat, currency_code, funded_by:
"mtogo" }`, the full purchased food value excluding the assumed 25% VAT, with
no commission. It is an obligation for the later monthly statement, not a
bank payout.

| Status | When                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------- |
| `400`  | An unknown field, a non-text reason or one over 1000 characters (`invalid_data`); nothing changes                |
| `401`  | As for `GET /partner/me`                                                                                         |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                                         |
| `404`  | `code: "order_not_found"`: another Restaurant's Order or an unknown one, answered identically                    |
| `400`  | `code: "order_not_awaiting_acceptance"`: the Order is accepted or further along; staff contact an operator (#49) |
| `400`  | `code: "acceptance_timing_unavailable"`: a legacy Order without a recorded deadline is left to an operator       |
| `409`  | `code: "order_changed"`: the record changed between the guarded read and the write; read the Order and retry     |

Each refusal carries `order` and `server_time`, as for acceptance.

### POST /partner/restaurants/{id}/open and POST /partner/restaurants/{id}/close

**Actor:** Restaurant staff (`restaurant_staff`, bearer token only). Opens or
closes the staff member's own Restaurant (spec stories 49-52). Operators have
no route for either; they close a Restaurant only by deactivating it. Neither
route takes a body.

```bash
curl -X POST http://localhost:9000/partner/restaurants/$RESTAURANT_ID/open \
  -H "Authorization: Bearer $TOKEN"
```

Opening sets `is_open: true`, records an `opened` history entry with the staff
member as actor and emits `restaurant.opened` (`{ id }`). Closing sets
`is_open: false`, records `closed` and emits `restaurant.closed`. Asking for
the state the Restaurant is already in returns it unchanged, records nothing
and emits nothing. Closing an inactive Restaurant is allowed and changes
nothing.

**Success:** `200` with the same `{ "restaurant": { ... } }` as
`GET /partner/restaurants/{id}`, for example after opening:

```json
{
  "restaurant": {
    "id": "res_01...",
    "is_active": true,
    "is_open": true,
    "receiving_new_orders": true,
    "reason": null
  }
}
```

(The other fields are as in `GET /partner/restaurants/{id}`.)

| Status | When                                                                                       |
| ------ | ------------------------------------------------------------------------------------------ |
| `400`  | `code: "restaurant_inactive_cannot_open"` (`not_allowed`): opening an inactive Restaurant  |
| `401`  | As for `GET /partner/me`                                                                   |
| `403`  | `code: "staff_access_revoked"`: as for `GET /partner/me`                                   |
| `404`  | `code: "restaurant_not_found"`: another Restaurant or an unknown one, answered identically |

## Food reference catalogue

### GET /store/food-catalogue

Reads the fixed global database catalogue for Customer declarations. No Customer
login is needed; Medusa requires `x-publishable-api-key`. No Restaurant identifier
or locale parameter is needed. Both languages are returned together; clients
choose `name.da`/`name.en` and `description.da`/`description.en` without replacing
stable identities. Records are ordered by EU number; food labels are ordered
halal, chili, garlic. Reads use `Cache-Control: no-store`.

**Success:** `200`, with `allergens` and `food_labels` arrays. An allergen has
`id`, `code`, `number`, `name: { da, en }`, `description: { da, en }` and `details`.
Each detail has `id`, `code` and `name: { da, en }`; its containing group supplies
the parent. A food label has `id`, `code`, bilingual `name` and `description`,
with no number or details. Example group identity: `code: "cereals", number: 1`;
example detail: `code: "wheat"`. Generated internal IDs are distinct from EU
numbers. This is a reference response, not a dish's declaration.

**Failure:** `400` for a missing or invalid publishable key, using Medusa's
standard error response. There are no create/update/delete catalogue routes.

The response contains no icon markup or URLs. Clients use a trusted static
code-to-symbol mapping and retain readable labels even for an unrecognized code.
Keep halal/chili/garlic separate from allergens. Declarations must retain
Contains/May contain/Unknown and explicitly none declared; absent information
must never become an allergen-free claim. Halal does not imply certification.

### GET /partner/food-catalogue

The same read contract for authorized `restaurant_staff` bearer tokens. The
workflow checks the current staff record, including revocation, on every read.
Inactive or closed Restaurants may read the catalogue. It is global reference
data; no other Restaurant's private menu data is returned.

**Success:** `200` with the same bilingual response and `no-store` header.

| Status | When                                                     |
| ------ | -------------------------------------------------------- |
| `401`  | Missing, expired or wrong-actor bearer token             |
| `403`  | Missing or revoked staff record (`staff_access_revoked`) |

## Restaurant menu

### GET /store/restaurants/{id}/menu

Reads the current menu of one active Restaurant for Customers and signed-out
visitors. No login is needed; Medusa requires `x-publishable-api-key`. There is
no locale parameter: every name and description carries both languages and the
client chooses `da` or `en`. The response is never cached
(`Cache-Control: no-store`), so a saved change shows on the next fetch.

```json
{
  "restaurant": {
    "id": "res_01…",
    "name": "Pizzeria Nørrebro",
    "address_city": "København N",
    "cuisines": ["pizza", "italian"],
    "description": {
      "da": "Napolitansk pizza fra stenovnen.",
      "en": "Neapolitan pizza from the stone oven."
    },
    "food_rating": { "average": 4.6, "count": 124 },
    "cover": null,
    "is_open": false,
    "receiving_new_orders": false,
    "reason": "restaurant_closed"
  },
  "categories": [
    {
      "id": "mcat_01…",
      "revision": 1,
      "name": { "da": "Pizza", "en": "Pizza" },
      "dishes": [
        {
          "id": "prod_01…",
          "variant_id": "variant_01…",
          "revision": 1,
          "name": { "da": "Pizza Margherita", "en": "Pizza Margherita" },
          "description": {
            "da": "Tomat og mozzarella",
            "en": "Tomato and mozzarella"
          },
          "price": {
            "amount": 109.5,
            "currency_code": "dkk",
            "includes_tax": true
          },
          "is_sold_out": false,
          "photo": null,
          "food_information": {
            "allergens": { "status": "unknown" },
            "labels": [
              { "code": "halal", "state": "unknown" },
              { "code": "chili", "state": "unknown" },
              { "code": "garlic", "state": "unknown" }
            ]
          }
        }
      ]
    }
  ]
}
```

| Field                             | Meaning                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `restaurant.address_city`         | The Restaurant's area, as on the homepage card (#284)                                                                                                                                                                                                                                                                                                                                      |
| `restaurant.cuisines`             | Cuisine codes from the fixed list (#279), in its order; may be empty                                                                                                                                                                                                                                                                                                                       |
| `restaurant.description`          | Both languages of the Restaurant's own sentence (#284), or `null` without one. A language without its own text has the other's                                                                                                                                                                                                                                                             |
| `restaurant.food_rating`          | The average food rating to one decimal and its count over the last 12 months of handovers (#284), or `null` below 10 ratings. Food ratings only: never experience or agent ratings, Feedback, Customers or Orders. One aggregate query                                                                                                                                                     |
| `restaurant.cover`                | `null` before a cover is attached, otherwise a read URL for the validated Restaurant cover. Staging issues a fresh signed URL on each menu read                                                                                                                                                                                                                                            |
| `restaurant.is_open`              | Whether staff have opened the Restaurant. A Closed Restaurant's menu stays readable                                                                                                                                                                                                                                                                                                        |
| `restaurant.receiving_new_orders` | Whether a new Order could be placed now. `reason` is `restaurant_closed` or `delivery_area_missing` when it is `false`, otherwise `null`                                                                                                                                                                                                                                                   |
| `restaurant.opening_hours`        | Only with the `opening_hours` flag on and hours set (#274): the week as `{ weekday, opens_at, closes_at }`, ISO weekday and minutes after Copenhagen midnight, in weekday and opening order. A `closes_at` before `opens_at` closes the next day; the period stays under the weekday it starts. Read in the same Restaurant read, nothing per dish; the flag off leaves the read unchanged |
| `restaurant.next_opening_at`      | Only with `opening_hours` and while the Restaurant is Closed: the next opening by its hours, a UTC instant, computed in memory. Copenhagen daylight-saving rules apply: a time in the skipped spring hour happens at 03:00, one in the repeated autumn hour at its first occurrence                                                                                                        |
| `categories`                      | The Restaurant's own categories in its order. A category without a valid dish is left out                                                                                                                                                                                                                                                                                                  |
| `categories[].id`, `revision`     | Stable category identity and the revision of its published names                                                                                                                                                                                                                                                                                                                           |
| `dishes`                          | The category's valid published dishes in the Restaurant's order, sold-out ones included                                                                                                                                                                                                                                                                                                    |
| `dishes[].id`                     | Stable dish identity (the product id). It does not change when the dish is edited                                                                                                                                                                                                                                                                                                          |
| `dishes[].variant_id`             | The dish's one sellable variant, which an Order line refers to                                                                                                                                                                                                                                                                                                                             |
| `dishes[].revision`               | Revision of the dish's published version. Every later change to its content, price or availability must raise it                                                                                                                                                                                                                                                                           |
| `dishes[].description`            | Both languages, or `null` when the Restaurant gave none                                                                                                                                                                                                                                                                                                                                    |
| `dishes[].price`                  | Current price in kroner including VAT and delivery. `amount` is in display units with at most two decimals (`109.5` is DKK 109.50); nothing is added to it and it is not in øre                                                                                                                                                                                                            |
| `dishes[].is_sold_out`            | The manual availability switch. A sold-out dish is shown but cannot be ordered                                                                                                                                                                                                                                                                                                             |
| `dishes[].photo`                  | `null` until dish photos are stored; clients show their placeholder                                                                                                                                                                                                                                                                                                                        |
| `dishes[].food_information`       | Allergen status is `unknown` or `supplied` with distinct `contains`, `may_contain` and `none_declared`. Entries include stable EU number, code, bilingual name and specific cereal/nut details. Unknown is never an allergen-free claim. Food labels are a separate ordered array of bilingual seeded labels with `yes`, `no` or `unknown` state; legacy dishes default to `unknown`.      |

A dish can be ordered only when `restaurant.receiving_new_orders` is `true` and
`is_sold_out` is `false`.

**Ordering handoff (#46).** A basket keeps `dishes[].id`, `variant_id`,
`revision` and `price.amount` as the Customer saw them. Before payment it reads
this route again: a dish that is missing was removed or is no longer valid, and
a different `revision`, `price.amount`, `is_sold_out` or
`receiving_new_orders` means the Customer must review the basket. Nothing is
substituted or charged at a higher price silently. This slice adds no basket or
payment behavior.

| Status | When                                                                                          |
| ------ | --------------------------------------------------------------------------------------------- |
| `200`  | The Restaurant is active, Open or Closed                                                      |
| `400`  | Missing or invalid publishable key (Medusa's standard response)                               |
| `404`  | `restaurant_not_found`: the Restaurant does not exist or is inactive. Both answer identically |

Only valid published dishes appear; the Restaurant module README defines valid.
The same definition gives Admin's `menu.published_dish_count` and the
`published_menu_missing` activation requirement.

### GET /store/restaurants/{id}/basket-dishes (#285)

The current names and photos of a basket's dishes, for the cart dropdown, the
checkout summary and Order history, without reading the whole menu: no prices,
food information, cover or rating. Not cached (`Cache-Control: no-store`).

**Actor:** anyone with the Customer app's `x-publishable-api-key`; no login

`?variant_id=variant_01…&variant_id=variant_02…` names 1-100 dish variants.
A variant that is not a published dish of this Restaurant is left out, and the
line then shows its own title.

```json
{
  "restaurant": { "id": "res_01…", "name": "Pizzeria Nørrebro" },
  "dishes": [
    {
      "variant_id": "variant_01…",
      "name": { "da": "Pizza Margherita", "en": "Pizza Margherita" },
      "photo": null
    }
  ]
}
```

`photo` has the menu's `url`, `card_url` and `thumb_url`.

| Status | When                                                                 |
| ------ | -------------------------------------------------------------------- |
| `400`  | No `variant_id`, or more than 100                                    |
| `404`  | `restaurant_not_found` (unknown or inactive Restaurant, as its menu) |

## Restaurant browsing (#119)

The Customer homepage lists participating Restaurants and filters them by
where they deliver. Both routes are public store reads: no login, only
Medusa's `x-publishable-api-key`. Neither changes a delivery area, a saved
address or a basket; the storefront never calls `/admin/postal-codes`.

### GET /store/restaurants

Lists the active Restaurants in name order, Open or Closed, with the shared
eligibility rule's `receiving_new_orders` and `reason`. Inactive Restaurants
are absent, exactly as their menus are. With a location, only the Restaurants
whose **delivery area** contains one of its codes are listed, each once; the
pickup address plays no part. The response is never cached
(`Cache-Control: no-store`), so activation, opening and delivery-area changes
show on the next fetch.

**Actor:** Customer or signed-out visitor

| Query         | Type   | Required | Rules                                                                   |
| ------------- | ------ | -------- | ----------------------------------------------------------------------- |
| `postal_code` | string | no       | Four digits, in the Danish register; matches by delivery-area code      |
| `town`        | string | no       | A whole town name from the lookup, case ignored; resolves all its codes |

At most one of the two. A code and a town together answer `location_ambiguous`.

```json
{
  "restaurants": [
    {
      "id": "res_01…",
      "name": "Pizzeria Nørrebro",
      "address_city": "København N",
      "is_open": true,
      "receiving_new_orders": true,
      "reason": null,
      "cover": null,
      "cuisines": ["pizza", "italian"],
      "food_rating": { "average": 4.6, "count": 124 },
      "delivery_area_match": {
        "served_postal_codes": 2,
        "location_postal_codes": 213
      }
    }
  ],
  "count": 1,
  "location": { "kind": "town", "name": "København K", "postal_codes": 213 }
}
```

| Field                               | Meaning                                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `restaurants[]`                     | An explicit public allowlist: identity, name, pickup city, opening and eligibility. Staff, contacts, terms, history and internal keys are never included                                |
| `restaurants[].cover`               | `null` before a cover is attached; otherwise the registered cover's read URL. Clients show the name placeholder when missing                                                            |
| `restaurants[].cuisines`            | Codes from the fixed cuisine list (#279) in its order, possibly empty; names come from `@dtc/i18n`. Clients filter on them, so the read stays one query                                 |
| `restaurants[].food_rating`         | The same food rating as the menu (#284): average and count over the last 12 months, or `null` below 10 ratings. All listed Restaurants' ratings come from one grouped query             |
| `restaurants[].opening_hours`       | Only with the `opening_hours` flag on and hours set (#274): the week, exactly as on the menu read. Absent otherwise, so the card looks as before                                        |
| `restaurants[].next_opening_at`     | Only with `opening_hours` and while the Restaurant is Closed: the next opening by its hours (UTC). The card shows "Åbner kl. 11:00" / "Opens at 11:00", with the weekday when not today |
| `restaurants[].delivery_area_match` | Only with a location: how many of the location's codes the delivery area contains. Below `location_postal_codes` means part of the town; exact eligibility needs the destination code   |
| `location`                          | `null` without a filter. For a code: `kind` `postal_code`, `postal_code`, the town `name` and `postal_codes` `1`. For a town: `kind` `town`, `name` and the number of registered codes  |

| Status | When                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------ |
| `200`  | The list, possibly empty                                                                               |
| `400`  | Missing or invalid publishable key; `postal_code` not four digits; `town` blank or over 255 characters |
| `400`  | `postal_code_unknown`: the code is not in the register                                                 |
| `400`  | `town_unknown`: no registered town has exactly that name                                               |
| `400`  | `location_ambiguous`: both parameters given                                                            |

A refused location is never answered with the unfiltered list.

### GET /store/postal-codes

The register search that operators use to pick a delivery area
(`searchPostalCodesWorkflow`), read-only for Customers: towns and
municipalities by text, any case, and postal codes by prefix. The storefront
groups the rows by town, so København K is one choice holding all 213 codes.

**Actor:** Customer or signed-out visitor

| Query | Type   | Required | Rules               |
| ----- | ------ | -------- | ------------------- |
| `q`   | string | yes      | 1 to 255 characters |

**Success:** `200` with `{ "postal_codes": [{ "postal_code", "name", "municipality" }] }`
in postal-code order, as `GET /admin/postal-codes` answers.

| Status | When                                                     |
| ------ | -------------------------------------------------------- |
| `400`  | Missing or invalid publishable key; `q` missing or blank |

Evidence: `integration-tests/http/restaurant-browsing.spec.ts`.

### Customer account language

Issue #85 uses the existing Medusa Customer boundary and core workflows:
`POST /store/customers` accepts the registration language in
`metadata.preferred_language`; authenticated Customers read it with
`GET /store/customers/me` and explicitly change it with
`POST /store/customers/me`. The field accepts only `"da"` or `"en"`; unsupported,
empty, non-string and null language values, null metadata and unknown top-level
fields return `400`. Omit metadata to leave it unchanged. Other metadata keys
retain Medusa's merge behavior. These routes still require a publishable key.

```json
{ "metadata": { "preferred_language": "en" } }
```

Success is `200` with the usual `{ "customer": { ... } }` response, including
`customer.metadata.preferred_language`. Updates always target the authenticated
Customer; another Customer ID in the request is refused. Signed-out and wrong-role
updates return `401`. Medusa Admin remains English only.

Security-message generation can read the current preference from the Customer
module's `metadata.preferred_language` (or the existing Customer HTTP boundary),
using the registration value for initial verification. It must not derive a
security-message language from an Order. This issue supplies the preference;
message generation belongs to the account-security work items. No Order is
updated, and no custom persistence model or migration is needed.

## Partner menu arrangement (#111)

`GET /partner/restaurants/{id}/menu-arrangement` requires current Restaurant staff
access and ownership. Returns `{ revision, categories }`, including empty
categories, bilingual names, category revisions and published dishes in saved
order. Attached dish photos carry a current read URL; dishes without photos
omit the `photo` field. Responses use `Cache-Control: no-store`.

`POST` at the same path accepts one strict body:

- `{ kind: "categories", revision, ids }`: complete category IDs in desired order.
- `{ kind: "dishes", revision, category_id, ids }`: complete dish IDs for that category.
- `{ kind: "move", revision, dish_id, source_id, target_id }`: append a dish to another owned category.

`revision` is the opaque GET revision. Successful requests return the new GET
shape. `409 menu_order_stale` includes `{ menu: { revision, categories } }` with
the actual state; `409 menu_order_invalid` rejects incomplete, duplicated or
foreign identifiers, including another Restaurant's source or target. Malformed
bodies return `400 menu_order_invalid`. Access follows the existing `401`/`403`
partner contract. Membership, positions, revisions and attribution are atomic;
refusals leave data unchanged. See the Restaurant module README for migration,
synchronization and HTTP evidence. No commerce identity or historical Order data
changes.

## Partner dish removal (#112)

### DELETE /partner/restaurants/:id/dishes/:dish_id

Authorized staff for the Restaurant send `{ "revision": 1 }` using the
currently displayed dish revision after confirming removal. Success returns
`200` with `{ "id": "prod_…" }`. The product and variant identities are
retained, while the dish no longer appears in current menus. The menu is
the source of availability for ordering; the underlying product remains stored. Ordering consumers must compare their saved
identities and revisions with the current menu and require Customer review
when a dish is missing or changed. Native Medusa product and cart endpoints
do not perform this menu check, so they alone cannot enforce the handoff.
Before-payment reconciliation belongs to the ordering feature. Existing Order
lines remain snapshots.

Invalid input returns `400 dish_input_invalid`; absent or foreign resources
return `404`, revoked staff receive `403 staff_access_revoked`, and stale
revisions return `409 dish_stale` with the current dish. Removing the last
valid published dish of an active Restaurant returns
`409 last_published_dish_while_active`, including when it is sold out.
Deactivate the Restaurant before removing that dish.

## Restaurant and dish photos (#113, #114)

Current staff may `POST /partner/restaurants/:id/cover` or
`POST /partner/restaurants/:id/dishes/:dish_id/photo` for their own Restaurant.
Both accept JSON `{ "request_id": "<UUID>", "revision": 1, "content": "<base64>" }`.
The revision comes from the partner Restaurant or dish read. `content` is the
actual JPEG, PNG or WebP bytes encoded as base64, not a URL or file ID. Success
returns `200` with `{ "cover": { "url": "…", "revision": 2 } }` or the same
shape under `photo`. The client never chooses a published URL or filename.
On staging, partner and Admin response URLs are presigned for one hour from
registered, processed files in the private Tigris bucket. A new read issues a
fresh URL. The unsigned `PHOTO_S3_FILE_URL` base is never returned to guests.
Customer reads (`GET /store/restaurants` and the menu) return stable URLs
instead, served by `GET /photos/:id/:file` below.

The request body is limited to 7 MB and decoded input to 5 MiB and 20 million
pixels. Processing times out after 10 seconds and permits two active decodes
per backend process. Output is metadata-free WebP, at most 1200 pixels on its
longest side (the menu banner's size, #278) and 1 MiB. Each Restaurant may have 100 attachments or 50 MiB of
processed output and upload 20 photos per UTC day. POST replaces an existing
photo after validating and storing the new output. DELETE on either path takes
`{ "request_id": "<UUID>", "revision": 1 }` and returns the same shape with
`url: null`. Every successful action increments the resource revision. Reads
after removal use the existing placeholder.

Invalid images return `400 photo_invalid`; quotas return `400 photo_quota` or
`400 photo_rate_limit`; stale revisions return `409 photo_stale`. Foreign targets return `404
photo_target_not_found`, revoked staff `403 staff_access_revoked`, and storage
failure `503 photo_storage_failed`. A retry with the same request ID and target
returns its result while it is still current; a superseded retry returns `409
photo_stale`. Reuse for another target or action returns `409
photo_retry_conflict`. Failed processing leaves published state untouched.

### GET /photos/:id/:file (#278)

**Actor:** anyone; no publishable key, since an `<img>` sends none.

The Customer homepage and menu return each cover and dish photo as
`{ "url": "<backend>/photos/phat_…/<file>.webp", "card_url": "<url>?w=640", "thumb_url": "<url>?w=320" }`.
`:id` is the photo attachment and `:file` its stored file name. `url` is the stored photo, at most 1200 pixels wide; `card_url` is a copy 640
pixels wide for homepage cards, and `thumb_url` a copy 320 pixels wide for dish thumbnails. Success returns `200`
`image/webp` with `Cache-Control: public, max-age=31536000, immutable`: a
replaced photo gets a new file and so a new URL, and a URL never changes
content. Only the registered file of a registered photo is served; any other
attachment or file name, or a removed photo, returns `404`. `w` accepts only
`640` and `320`; any other value returns `400` before any image work, so the server
cannot be made to resize at will. A resize waits for the same two image
processors as uploads (up to 32 waiting; beyond that it is refused), and the
backend keeps up to 32 MB of served photos in memory, least recently used
dropped first.

## Customer email-change notices (#93)

### GET /admin/customer-email-change-notices

**Actor:** MTOGO operator (authenticated admin user).

Returns `200` with `notices`, containing the Customer ID, masked old and new
addresses and language for the oldest failed notice of each Customer. No
confirmation link is returned. After a retry, the next notice becomes visible.
An unauthenticated or unauthorized caller cannot access this endpoint.

### POST /admin/customer-email-change-notices/:customer_id/retry

**Actor:** MTOGO operator (authenticated admin user). No request body is needed.

Retries the Customer's oldest failed notice. Success returns `200` with
`{ "delivered": true }`. A Customer without a pending notice receives a
`customer_old_email_notice_not_pending` error. Delivery errors leave the notice
pending for a later retry. An unauthenticated or unauthorized caller cannot
access this endpoint.

## Operator dish inspection (#136)

### GET /admin/products/:id/dish

Requires an authenticated Medusa `user` (session, bearer or API key).
Restaurant staff and Customers cannot use their actor credentials here.
Returns `200 { dish }` with `restaurant: { id, name }`,
`category: { id, name: { da, en } }`, `name: { da, en }`,
`description: { da, en } | null`, `is_sold_out`
and `photo: { url } | null`. The category must belong to the linked Restaurant.
Descriptions come from the Restaurant-owned menu content, with nullable language
values retained for operator inspection of incomplete data. Both absent returns
`description: null`. Inactive Restaurants remain available for inspection. An ordinary Product without a linked
dish returns `200 { dish: null }`; a missing Product returns `404
product_not_found`. No mutation is exposed.

Photo reads resolve only the current registered attachment belonging to this
Restaurant and Product, through Medusa's File Module. Stored unsigned photo
URLs and generic Product images are not exposed as dish photos. Staging uses
short-lived signed URLs; the local provider uses its development static URL.
Responses use `Cache-Control: no-store`. A failed photo-provider read returns `photo: null` while preserving dish
details. The widget shows a named placeholder; general API failures still offer
Retry. Product and Restaurant menu reads share the same registered-photo reader.

### GET /admin/restaurants/:id/menu

Requires the existing authenticated operator access to `/admin/restaurants*`.
Returns `200 { restaurant_id, categories }` for an existing Restaurant, including
an inactive one. Each category contains `id`, bilingual `name` and `dishes`;
each dish contains its Product `id`, bilingual `name`, DKK `price`, manual
`is_sold_out` and current registered `photo: { url } | null`. Only that
Restaurant's valid published dishes are included, in the existing menu order.
A missing Restaurant returns `404 restaurant_not_found`. Responses use
`Cache-Control: no-store`. This read reuses the existing menu and photo
projection; it exposes neither menu editing nor stock quantities.

## GET /admin/products/{id}/dish/photo (#150)

Operator-only (Admin session, bearer or API key). Redirects (302,
`private, max-age=300`) to a fresh read URL of the registered dish photo owned
by the Product's linked Restaurant. With no photo, a removed or unreadable
photo, an unlinked, deleted or unknown Product, it returns 200 with a
placeholder SVG so the native Admin row keeps rendering. It is the `thumbnail`
value stored on dish Products; see [Admin customizations](../admin/README.md).
The browser reuses the redirect for five minutes; the read URL lives an hour
(`download_file_duration`), so a reused redirect never points at an expired URL
(#253). The placeholder is `no-store`, so a new photo shows at once.

### `GET /admin/feedback/statistics`

Operator-only. It accepts
`period=last_30_days` (the default, the last 30 × 24 hours up to now),
`previous_month` (the calendar month before the current one in Copenhagen time,
from midnight to midnight, so it matches #53's bonus month across daylight-saving
changes), `last_12_months` (the same instant a year earlier up to now, the
period of the public food rating, #284) or `all_time` (every Feedback and
delivered Order; `from` and `to` are `null`). Orders are grouped by handover time, not by when they were rated.
It returns `200` with `period` containing the inclusive `from` and exclusive `to` instants,
`experience`, `restaurants`, and `agents`. Each summary contains `average`
(null when unrated), `count`, a 1–5 `distribution`, and `delivered_orders`.
Rows also contain `id`, `name`, and `is_active`; they are sorted by name.
Restaurant ratings are food ratings, agent ratings describe only agents, and
experience is platform-wide.
An unsupported period or unknown query parameter returns `400`. A caller without
valid operator authentication is refused with `401` or `403`.

### Feedback eligibility in tracking (#217)

`GET /store/orders/:id/tracking` includes `feedback_eligibility`, with status,
`can_submit`, and `closes_at`. The existing Feedback workflow decides
eligibility. This is not a recorded invitation.

### Partner opening hours (#273)

`GET /partner/restaurants/:id/opening-hours` returns `{ revision, periods }`
and, as on the partner Restaurant read, `next_change` when the hours will
change the Restaurant (#275).
`PUT` replaces the week with the same shape. Each period is
`{ weekday, opens_at, closes_at }`: ISO weekdays 1–7 and local minutes in
15-minute steps, where a closing time earlier than opening is the next day.
An empty array clears the week. Invalid weeks answer `400` with `problems`
containing a weekday, zero-based period index and code; a stale revision
answers `409`. Other Restaurants answer `404`, and staff authorization is
checked for every request. The default-off `MTOGO_FF_OPENING_HOURS` flag
withholds both routes with `404`; `/partner/me` reports its `opening_hours`
feature. A successful save applies the hours at once under the same lock
(#275): if the latest boundary is newer than the latest opening or
participation entry in History, the Restaurant opens or closes with an
`opening_hours` History entry, so shortening today's closing past now closes
it immediately.

**Actor:** Authorized Restaurant staff, for their own Restaurant.

The `PUT` request requires a non-negative integer `revision` and a `periods`
array. Each period requires integer `weekday`, `opens_at` and `closes_at` values;
there may be at most two periods per weekday, with no overlap or equal times.

```json
{
  "revision": 0,
  "periods": [{ "weekday": 1, "opens_at": 660, "closes_at": 1320 }]
}
```

**Success:** `200` with the saved `{ "revision": 1, "periods": [...] }`;
`GET` returns the same shape for the current week.

| Status | When                                                                                      |
| ------ | ----------------------------------------------------------------------------------------- |
| `400`  | The request or week is invalid; week validation includes `problems` with field locations. |
| `401`  | The caller is not authenticated.                                                          |
| `403`  | Staff access was revoked during a save.                                                   |
| `404`  | The Restaurant belongs to another staff member or the Feature is disabled.                |
| `409`  | The revision is stale.                                                                    |

### Scheduled delivery times (#300)

With `scheduled_delivery` and `opening_hours` enabled,
`GET /store/carts/:id/delivery-times` returns `server_time` and `times` for
an owned Customer cart. Each time has an `at` UTC instant and a Copenhagen
`label`. The route returns 404 when `scheduled_delivery` is off, and an empty
list when the basket has no qualifying times or the Restaurant is not receiving
new Orders. Checkout version 2 may record
`requested_delivery_at`; version 1 remains an as-soon-as-possible checkout.
Placement checks the requested time again and refuses an unavailable time with
`requested_delivery_time_unavailable` before payment. The route requires a
Customer session owning the cart and a publishable key; it returns 200 for a
valid cart, 401 for a caller without access, and 404 when the flag is off.

For example, a successful response is:

```json
{
  "server_time": "2026-12-01T09:00:00.000Z",
  "times": [{ "at": "2026-12-01T10:00:00.000Z", "label": "11:00" }]
}
```

Customer tracking (#335) adds `progress.delivery.location.distance_m`: approximate
straight-line metres from the permitted Agent sample to the recorded delivery
destination, rounded to 100 m. It is null when either coordinate pair is unavailable,
including before pickup and after tracking ends. Stale samples retain their distance
and stale status. This read makes no external routing calls.
