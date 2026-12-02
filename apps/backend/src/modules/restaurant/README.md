# Restaurant module

Owns Restaurant registration and setup: name, structured pickup address, phone,
email, separate participation (`is_active`) and opening (`is_open`) flags, the
delivery area, the commercial terms agreement, the Restaurant's staff and its
history. Both flags default to false. The first migration creates the Restaurant table and a
pickup address index that allows duplicates. The second adds the delivery-area
and terms tables. The third adds the staff table, the fourth the staff
invitation table and the fifth the history entry table.

## Data models

| Model                      | Owns                                                                                                                                                                                                                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Restaurant`               | Name, structured pickup address, contacts, `is_active`, `is_open`, `cuisines` (codes from the fixed list, #279), `description_da` and `description_en` (nullable plain text, at most 160 characters each, checked by the database, #284)                                                              |
| `DeliveryAreaPostalCode`   | One four-digit `postal_code` the Restaurant delivers to. Unique per Restaurant among rows that are not soft-deleted                                                                                                                                                                                   |
| `CommercialTermsAgreement` | The agreement to `terms_version` `common_mvp_v1`, with `agreed_at` (UTC, set when recorded) and `recorded_by` (the operator's user id). At most one current agreement per Restaurant; removed ones are soft-deleted                                                                                   |
| `RestaurantStaff`          | A person who may operate the Restaurant: `name`, `email`, `status` (`pending`, `authorized` or `revoked`), `invited_by`, `accepted_at`, `revoked_at`, `revoked_by`. The email is unique among pending and authorized staff; revoked staff stay on record as former staff                              |
| `StaffInvitation`          | The current invite `token` and `expires_at` of one pending staff member. Deleting the staff member deletes the invitation                                                                                                                                                                             |
| `RestaurantHistoryEntry`   | One change of participation or opening, append-only: `kind` (`activated`, `deactivated`, `opened` or `closed`), `occurred_at` (UTC), `actor_type` (`user`, `restaurant_staff`, or `opening_hours` for a scheduled change), `actor_id`, `actor_name` (a snapshot of the name at the time) and `reason` |
| `MenuCategory`             | One flat, Restaurant-owned category with both names, `position`, `revision`, removal flag and change history (see [Bilingual menu categories](#bilingual-menu-categories-104))                                                                                                                        |
| `MenuDish`                 | The Restaurant-owned state of one dish, linked to its product: both names, optional descriptions, `is_sold_out`, `position` and `revision` (see [Published menu](#published-menu-and-the-customer-read-105))                                                                                          |

`RestaurantModuleService` extends `MedusaService` with generated CRUD. Workflows
under `src/workflows/restaurants` own registration, edits, duplicate warnings,
the delivery area and the commercial terms. API routes and Admin never mutate the
module directly. Every mutation step has compensation, and each delivery-area or
terms change takes a lock on `restaurant:<id>` so the guards for active
Restaurants cannot race activation or deactivation. Opening and closing by
staff live in `src/workflows/restaurant-staff` and take the same lock. Category
management lives in `src/workflows/menu-categories` and uses this lock too.

The module link `src/links/restaurant-product.ts` connects a Restaurant to a list
of products, its dishes, as in Medusa's Restaurant-Delivery Marketplace recipe.
The one-to-one `restaurant-stock-location.ts` link connects every Restaurant to
the native stock location used for pickup fulfillment. Registration creates it
with the structured pickup address, and Restaurant edits keep its name, address
and phone aligned. The idempotent `restaurant-pickup-locations` migration script
creates the missing link and location for Restaurants registered before #192.
Each `MenuDish` belongs to one `MenuCategory` within the Restaurant module.
Category removal checks this relation, including unpublished and sold-out dishes.
The `menu-dish-product.ts` link joins a Product to its Restaurant-owned dish content.

## Restaurant staff

Staff sign in to the partner app (`apps/partner`, ADR-0017) with the
`restaurant_staff` actor type and Medusa's email and password provider. The
staff member's auth identity holds their staff id in its app metadata
(`restaurant_staff_id`), set by `createAuthorizedStaffWorkflow` with core-flows'
`setAuthAppMetadataStep`. Staff become authorized by accepting an invitation;
the demonstration seed also creates one authorized staff member directly.

### Invitations

Only MTOGO operators give staff access (ADR-0008). Invitations follow Medusa's
admin invite pattern, without an email service: the operator copies the link
from Admin and sends it themselves.

- `inviteRestaurantStaffWorkflow` creates a `pending` staff member with
  `invited_by` set to the operator and a `StaffInvitation`. Its token is a JWT
  signed with the backend's `JWT_SECRET`, holding `staff_id` and `email` and a
  fresh JWT ID, valid for 24 hours (`expires_at`). Pending staff and their
  invitation are created in separate steps with compensation. If token generation,
  invitation persistence or a later workflow step fails, rollback removes the
  new records so the operator can retry the same email.
- An email is refused with `email_has_login` (`INVALID_DATA`, `400`) when it
  already has a staff/operator `emailpass` login, or belongs to pending or
  authorized staff of any Restaurant. The comparison ignores case. A same-email
  Customer login uses the isolated `customer-emailpass` provider and may coexist
  with a staff invitation (issue #84).
- `resendStaffInvitationWorkflow` issues a new token and expiry, so the previous
  link stops working. `cancelStaffInvitationWorkflow` deletes the pending staff
  member together with the invitation and its token.
- Resend and cancel apply only to pending staff of that Restaurant; anything
  else is `staff_invitation_not_found` (`NOT_FOUND`).
- All three take the `restaurant:<id>` lock. Inviting also takes a
  `staff-email:<lowercased email>` lock, so two Restaurants cannot invite the
  same email at once. It takes the two in that order, one `acquireLockStep`
  each (#195): a single acquire of both kept the key it got when the other was
  busy and could not take it back, so the losing invitation timed out with a
  500 and its Restaurant stayed locked for the lease.
- The pure `isStaffInvitationUsable` rule decides whether a token still works: it
  must be the invitation's current token and not yet expired.

### Accepting an invitation

Accepting follows Medusa's admin invite accept. The partner app first
registers an email and password login for the invited email with the
`restaurant_staff` actor type, then calls accept with that registration token.

- `retrieveStaffInvitationWorkflow` backs the public invitation page. It
  returns the Restaurant's name and the invited name and email.
- `acceptStaffInvitationWorkflow` checks the link, then checks that the login is
  for the invited email (pure `isInvitedEmail`: whole email, case ignored) and
  is not already staff. Under the `restaurant:<id>` lock it checks the token
  again, makes the staff member `authorized` with `accepted_at`, deletes the
  invitation and stores the staff id in the login's app metadata. Every step
  has compensation, so a failure leaves the invitation pending for a retry.
- Expired, replaced, used, cancelled and unknown tokens all get
  `invitation_invalid` (`NOT_ALLOWED`, `400`), so the reason is never revealed.
  A login for another email, or one that is already staff, is refused the same
  way.
- Admin then lists the person under authorized staff, and readiness counts
  them.

`retrievePartnerRestaurantWorkflow` shows staff their own Restaurant, read-only:
details, delivery area with town names, `is_active`, `is_open` and Receiving
new Orders. Any other Restaurant answers `restaurant_not_found` (`NOT_FOUND`),
exactly like one that does not exist.

Invite links are `<partner_url>/invite?token=<token>` (`staffInvitationLink`).
The module option `partner_url` comes from `PARTNER_PUBLIC_URL` in
`medusa-config.ts` and defaults to `http://localhost:8100`; set it to the
partner app's public URL in every deployed environment.

The Restaurant detail lists staff grouped by the pure `groupRestaurantStaff`
rule, oldest first: `pending` (with the invitation's expiry and link), `authorized`
and `former` (revoked).

`retrieveAuthorizedStaffWorkflow` starts every partner request: it refuses with
`staff_access_revoked` (`FORBIDDEN`, `403`) unless the staff record exists and is
`authorized`, so a revocation takes effect on the next request instead of when
the token expires. For revoked staff the refusal carries the Restaurant's name
as a response field (`withResponseFields`, added to the response by the API's
error handler). See `GET /partner/me` in the API README.

### Revoking access

`revokeRestaurantStaffWorkflow` takes the Restaurant's lock and marks authorized
staff `revoked` with `revoked_at` and `revoked_by` (the operator's user id). The
record and the login stay, so history keeps the person's name and the login's
staff id leads to the same refusal when they sign in again (ADR-0008, ADR-0014).
Revoking staff that is already revoked changes nothing. Pending staff are
cancelled, not revoked, and get `authorized_staff_not_found`. Revocation changes
neither `is_active` nor `is_open`. A returning person needs a new email in the
MVP.

The pure `staffRevocationWarnings` rule gives `last_authorized_staff` when the
staff member is the only authorized one, so Admin warns that nobody could open
the Restaurant or accept Orders and suggests deactivation. With the
`opening_hours` flag on and opening hours set, it gives `opening_hours_will_open`
instead: the hours keep opening the Restaurant with nobody to accept Orders, so
Admin says that and suggests deactivation (#276). It is a warning, not a
refusal.

A delivery area holds only postal codes from the Danish register in the
`postal-code` module; the workflow refuses any other code with
`postal_code_invalid`, naming each unknown code. One locked workflow,
`changeDeliveryAreaWorkflow`, adds and removes codes all-or-nothing, so an
operator can add a whole town such as København K (213 codes) in one change. The
pure `planDeliveryAreaChange` rule works out which codes to create and remove.

Adding a postal code the Restaurant already serves, or recording terms it already
agreed to, changes nothing. Removing a postal code or the terms soft-deletes the
row, so who agreed when stays on record (ADR-0014). Adding the same postal code
or recording terms again later creates a new row. The pickup postal code is never
added to the delivery area automatically.

## Readiness and commercial terms

The pure `evaluateActivationRequirements` rule takes the Restaurant's facts
(address and contact fields, authorized staff count, whether terms are agreed,
published dish count, delivery-area postal-code count). It returns the missing
codes in checklist order: `pickup_address_missing`, `contacts_missing`,
`authorized_staff_missing`, `commercial_terms_missing`, `published_menu_missing`,
`delivery_area_missing`. An empty list means the Restaurant may be activated.
Readiness counts authorized staff only: pending invitations and former staff do
not count. The published dish count is the number of valid published dishes,
by the one definition the Customer menu also uses (see
[Published menu](#published-menu-and-the-customer-read-105)): a linked product
with status `published` alone does not count, and sold-out dishes do (rule A8).

## Activation

`activateRestaurantWorkflow` takes the `restaurant:<id>` lock and reads the
facts again, so a stale Admin page cannot activate an incomplete Restaurant. A
missing requirement refuses with `activation_requirements_missing`
(`NOT_ALLOWED`, `400`): the message names the missing codes and the response
carries them as `missing`. Otherwise it sets `is_active` and leaves `is_open`
false, records an `activated` history entry with the operator as actor and
emits `restaurant.activated` (`{ id }`). Activating an active Restaurant changes
nothing, records nothing and emits nothing. Every step has compensation: a
later failure in the same workflow makes the Restaurant inactive again and
removes the entry, because the change it records never took effect. Committed
entries are never changed or deleted.

## Deactivation and reactivation

`deactivateRestaurantWorkflow` takes the `restaurant:<id>` lock, so it cannot
race opening or a setup change. The reason is required: the route refuses a
missing, empty or blank one with `deactivation_reason_required`
(`INVALID_DATA`). It sets `is_active` and `is_open` to false, records
`deactivated` with the operator and the reason, and emits
`restaurant.deactivated` (`{ id }`), plus `restaurant.closed` when it was open.
The pure `planDeactivationHistory` rule decides
what is recorded: an open Restaurant records `closed` (operator as actor, no
reason) before `deactivated`, so newest first shows the deactivation on top; an
inactive one records nothing and emits nothing. Compensation restores the
previous `is_active` and `is_open`.

Reactivation is activation again: `activateRestaurantWorkflow` checks every
requirement and leaves the Restaurant Closed.

## Opening and closing

Staff open and close their own Restaurant with `openRestaurantWorkflow` and
`closeRestaurantWorkflow` (spec stories 49-52). Operators have no route for
either; they close a Restaurant only by deactivating it. Each workflow takes
the `restaurant:<id>` lock first, so opening cannot race deactivation or a
revocation. It then checks the staff member is still authorized
(`staff_access_revoked`) and that the Restaurant is their own
(`restaurant_not_found` otherwise). The pure `planOpeningChange` rule decides
what happens:

- opening an inactive Restaurant is refused with
  `restaurant_inactive_cannot_open` (`NOT_ALLOWED`, `400`)
- asking for the state the Restaurant is already in changes nothing, records
  nothing and emits nothing
- otherwise `is_open` changes, an `opened` or `closed` entry is recorded with
  the staff member as actor (`actor_type` `restaurant_staff`), and
  `restaurant.opened` or `restaurant.closed` (`{ id }`) is emitted

Closing is always allowed, so staff can never be stuck Open. Compensation
restores the previous `is_open` and removes the entry. Both workflows answer
with the same Restaurant view as `retrievePartnerRestaurantWorkflow`.

While a Restaurant is active, two setup changes are refused with `NOT_ALLOWED`,
read under the same lock:

- a delivery-area change that leaves no postal code (the pure
  `emptiesActiveDeliveryArea` rule): `last_postal_code_while_active`. Replacing
  every code in one batch is allowed.
- removing the commercial terms: `commercial_terms_required_while_active`.

## History

History entries are appended by `recordRestaurantHistoryEntriesStep`, which
snapshots the actor's name: an operator's first and last name, or their email
when Admin has no name for them, and a staff member's name. Entries recorded
together share the true `occurred_at` and get monotonic ULID ids, so ordering by
`occurred_at` then `id` keeps their order. `listRestaurantHistoryWorkflow` lists
one page of them newest first, with the total count.

`COMMON_MVP_TERMS_V1` holds the terms shown read-only in Admin (ADR-0006):
marginal commission of 6% up to DKK 100, 5% to DKK 500, 4% to DKK 1,000 and 3%
above, and a DKK 100 monthly service fee, all excluding VAT.

`pickup_address_key` is an internal normalized representation of street, postal
code and city. Unicode normalization, case and whitespace are ignored when
comparing addresses. Matching addresses are allowed; responses include
`same_pickup_address` and the other Restaurant IDs. The key is omitted from API
responses. Search uses the model's searchable name and pickup postal code.

The pure `evaluateNewOrderEligibility` rule returns `receiving_new_orders` and
`reason`, in this precedence: `restaurant_inactive`, `restaurant_closed`,
`delivery_area_missing`, then `destination_not_served` when a destination is
supplied. Responses evaluate it with the Restaurant's delivery area, so Admin
and the partner app always show the same status and reason. An activated
Restaurant reports `restaurant_closed` until its staff open it. #46 calls the
rule with the Customer's destination at checkout.

## Demonstration seed

After migrations, from `apps/backend`:

```bash
NODE_ENV=development npm exec medusa exec ./src/scripts/seed-demo-restaurant.ts
```

This registers synthetic **Pizzeria Nørrebro**, Nørrebrogade 1, 2200 København N,
phone +45 12 34 56 78, email `kontakt@pizzeria.example`. It starts Inactive and
Closed, without terms, menu or delivery area. Running the seed again preserves an
existing Restaurant with the same name and email.

With `SEED_STAFF_EMAIL` and `SEED_STAFF_PASSWORD` set, the seed also registers
that email and password as a `restaurant_staff` login and makes it the
Restaurant's authorized staff member, **Sofie Jensen**, so the partner app can be
signed in to. Without them it creates no staff. Running it again with the same
email changes nothing. The verification harness sets both to disposable values.

```bash
SEED_STAFF_EMAIL=staff@pizzeria.example SEED_STAFF_PASSWORD=<choose one> \
  NODE_ENV=development npm exec medusa exec ./src/scripts/seed-demo-restaurant.ts
```

The script refuses remote databases. It permits a loopback development database,
or a loopback disposable database named `medusa_ci_*`. The application verification
harness runs it after migrations in its isolated source snapshot.

### Menu seed

```bash
NODE_ENV=development npm exec medusa exec ./src/scripts/seed-demo-menu.ts [restaurant_id]
```

This publishes one valid synthetic dish in the real menu model for the
Restaurant with that id, or for Pizzeria Nørrebro without one: the category
**Pizza** with **Pizza Margherita (syntetisk)** / **Pizza Margherita
(synthetic)**, DKK 95. Activation rule A9 and the Customer menu can then be
demonstrated with synthetic fixtures. Staff can instead create their own dishes
through the partner app (#106). It runs
`publishSyntheticMenuWorkflow`, which takes the Restaurant's lock and rolls
back completely if a step fails. Running it again for the same Restaurant
changes nothing. If the pre-#105 single-title seed already exists, the command
creates a valid bilingual replacement under a distinct handle and retains the
old product and variant for historical references. The old product remains
excluded from the menu and readiness count. Repeating the upgrade creates
nothing more. It has the same database restriction as the Restaurant seed.

```bash
NODE_ENV=development npm exec medusa exec ./src/scripts/seed-demo-menu.ts <restaurant_id> showcase
```

`showcase` publishes a fuller menu for the Customer menu journey instead: a
second, sold-out pizza at DKK 109.50, the category **Drikkevarer** / **Drinks**
with a lemonade that has no description, and the empty category **Desserter** /
**Desserts**. It also links one published product that has only its single
native title. That product is deliberately not a valid dish, so it stays off
the menu and out of the readiness count (3 published dishes).

Staff now publish real dishes from **Menu** in the partner app. The synthetic
seed remains for disposable demos and existing browser/activation fixtures;
it is no longer required for staff onboarding. Its loopback/disposable-database
safety restrictions are unchanged.

Demo: with terms, a delivery area and authorized staff in place, **Activate**
on Pizzeria Nørrebro is refused with "Published menu missing". Run the menu
seed, press **Activate** again, and the Restaurant is Active and Closed, with a
History entry naming the operator.

Demo of deactivation: on the active Restaurant, removing its last postal code
or its commercial terms is refused with a message to deactivate first.
**Deactivate** without a reason is refused; with a reason the Restaurant is
Inactive and Closed and the History shows "Deactivated by" with the reason.
**Activate** again and it is Active and Closed.

## Verification

- HTTP activation: rules A1–A7 refused with exactly the missing codes, A5b (only
  a published product without bilingual dish content) refused, A8 (every
  published dish sold out) and A9 (menu seed) activated and still Closed, the
  `activated` history entry with time and operator (name, or email without
  one), the `restaurant.activated` event, a second activation recording
  nothing, the menu seed run twice, `404`s and operator-only access.
- HTTP deactivation: a missing, empty, blank or non-text reason refused with
  `deactivation_reason_required` (and a reason over 1,000 characters), Inactive
  and Closed with a reason, `closed` and `deactivated` with the operator for an
  open Restaurant, nothing recorded or emitted for an inactive one, the
  `restaurant.deactivated` event, reactivation checking the requirements again
  and staying Closed, the last postal code (single and batch) and the terms
  refused while active and allowed after deactivation, `404` and operator-only
  access.
- HTTP opening and closing: an active Restaurant opened and closed with the
  same status in the partner app and Admin, `opened` and `closed` recorded
  with the staff member, the `restaurant.opened` and `restaurant.closed`
  events, a repeat recording and emitting nothing, opening refused with
  `restaurant_inactive_cannot_open` while inactive and after deactivation,
  closing an inactive Restaurant changing nothing, no token, Admin user and
  Customer tokens refused, another or unknown Restaurant `404`, revoked staff
  `403`, and no operator route.
- Pure eligibility, opening plan, activation-requirement, postal-code, seed-safety and staff
  invitation (link, token usability, grouping, revocation warning) decision tables:
  `npm run test:unit`.
- HTTP registration, edits, address warnings, validation, search, pagination and
  operator-only access, plus the delivery area, commercial terms and readiness:
  `npm run test:integration:http` with disposable PostgreSQL.
- HTTP staff invitations: invite, resend (new token and later expiry), cancel,
  `email_has_login` for operator and staff emails, same-email Customer coexistence, validation, `404`s
  and operator-only access.
- HTTP staff revocation: Former staff with when and by whom, the
  `last_authorized_staff` warning, revoking the last one without changing
  participation or opening, the revoked person's next request and new sign-in
  refused with the Restaurant's name, a second revocation, `404`s for unknown,
  pending and other Restaurants' staff, and operator-only access.
- HTTP staff sign-in and `GET /partner/me` access: Admin user, Customer and
  malformed tokens, a login without staff, and revoked staff.
- HTTP invitation page and accept: a valid link; expired, resent, cancelled,
  used and unknown links; a login for another email; a login that is already
  staff; no or wrong actor; rollback when linking the login fails; and Admin
  counting the accepted person.
- HTTP `GET /partner/restaurants/{id}`: details, delivery area and
  participation; another Restaurant and an unknown one answer `404`; no token,
  wrong actor, a login without staff and revoked staff are refused.
- Partner journeys (Danish sign-in, wrong password, Overview, English kept after
  reload, sign-out leaving a Customer's cookie alone; accepting an invitation,
  seeing the Overview with details and "Afventer aktivering af MTOGO", and the
  used link showing the invalid message): `apps/partner/e2e`, in the same root
  `npm run verify:applications`.
- Operator journey: root `npm run verify:applications`, following the documented
  disposable database setup. Admin navigation: **Restaurants**, **Create**, then
  **Details → Edit**, then the **Delivery area**, **Commercial terms**,
  **Staff**, **Activation readiness** (with **Activate**) and **History**
  sections. The activation journey sees activation refused without a menu, runs
  the menu seed and activates. The deactivation journey is refused removing the
  last postal code and the terms of the active Restaurant, is refused
  **Deactivate** without a reason, deactivates with one and reactivates it
  Closed. The staff journey invites,
  copies the link, resends, cancels and is refused an email with a login. Text is English only (ADR-0018).

## Bilingual menu categories (#104)

`MenuCategory` belongs to exactly one Restaurant through a required foreign key.
It has no parent or sharing relation. Both trimmed names (`name_da`, `name_en`),
its integer revision, removal flag and successful-change history are saved in
one row write. Names require 1–120 characters per language and allow only
letters (any script, with accents), numbers, spaces and basic punctuation
(`. , - ' ’ & ( ) / ! ? : + " %`), with at least one letter or number.
Markup, braces, emoji, other symbols and control characters are refused by
`CATEGORY_NAME_PATTERN` in `src/workflows/menu-categories/validation.ts`, which
HTTP validation and direct workflow callers share. React still renders names as
text nodes. Empty categories remain visible to staff.

The installed Product Module 2.22.4 provides a category tree and many-to-many
Product membership. Those do not express the agreed flat, exclusive ownership.
The installed Translation Module is disabled by default behind
`MEDUSA_FF_TRANSLATION`; it stores language records separately. This slice uses
explicit bilingual columns, as the food catalogue does, without enabling that
flag or introducing a partially translated publication. This adapts the recipe's
Product/link pattern rather than adopting its shared category tree.

Every mutation acquires `restaurant:<id>`, then rechecks staff authorization and
Restaurant ownership. This shares synchronization with revocation, opening and
participation. New categories append using a position assigned under that lock,
including removed records when calculating the next position. Renaming preserves
position. Every later dish membership workflow must use the same lock and verify
that the category belongs to that dish's Restaurant and is not removed.

Creation requires a client-generated `request_id` and revision `0`. The key is
unique within a Restaurant; the original trimmed names are retained. An exact
retry returns the existing category without another change or history entry.
Reusing the key with different names returns `category_retry_conflict`; retrying
a creation after removal returns `category_retry_removed`. Keys remain reserved
for the lifetime of the Restaurant. After a lost rename response, refresh and
review the current revision rather than blindly overwriting it.

Rename and removal require the last-read category revision. A competing save
returns `409 category_stale`. Nonempty removal returns
`409 category_not_empty` at the workflow boundary. A removed category stays as a
tombstone (`is_removed`) with its key, revision and audit history; it is excluded
from staff lists. No Product or historical Order is deleted or rewritten.

History is an append-only `history.entries` JSON array on the category, recording
change kind, actor id, actor-name snapshot and UTC time (and both names for saves).
The category row supplies resource and Restaurant identity. Sharing the atomic
row write ensures the published names, revision and history cannot diverge.
Compensation restores all of them together if a later workflow step fails.
Rejected changes and exact creation retries append nothing. There is no history
screen, separate draft or publication status; the current row is the complete
publication to use on the next menu fetch. Dish and public-menu journeys remain
outside #104.

The partner routes are `GET/POST /partner/restaurants/{id}/categories` and
`POST/DELETE /partner/restaurants/{id}/categories/{category_id}`. They declare the
Restaurant-staff actor, refuse another Restaurant/category as `404`, and return
`403 staff_access_revoked` for revoked staff. Bodies use `{ name: { da, en },
revision }`, adding `request_id` for creation; deletion needs only `revision`.
Lists and mutations expose `{ id, name: { da, en }, revision }`. Invalid bodies
return `400 category_input_invalid`. The central handler preserves category
conflict codes because Medusa's default 2.22.4 handler replaces conflict codes
with `invalid_state_error`.

HTTP and direct workflow evidence live in
`integration-tests/http/menu-categories.spec.ts`; the disposable partner journey
is `apps/partner/e2e/menu-categories.spec.ts`. They cover bilingual boundaries,
ownership/revocation, flat input, retries, stale saves and nonempty removal;
the browser covers translated forms, retained input, safe text rendering,
reviewing a competing save, narrow layouts and unsaved-navigation confirmation.

## Published menu and the Customer read (#105)

`MenuDish` holds the Restaurant-owned state of one dish, apart from the native
product: both trimmed names (`name_da`, `name_en`), optional descriptions
(`description_da`, `description_en`), the manual `is_sold_out` switch, the
`position` within its category and the `revision` of the published version.
The link `src/links/menu-dish-product.ts` joins one product to one `MenuDish`.
Ownership stays on the existing links: Restaurant to products, and each product
to one `MenuCategory`. Declarations, photos and staff editing come with later
slices of #44.

### One validity definition

`publishedMenuOf` in `src/workflows/menu/published-menu.ts` is the only
definition of a valid published dish. `readPublishedMenu` reads the records and
applies it. Activation readiness counts its dishes and
`GET /store/restaurants/{id}/menu` shows its dishes, so the two cannot disagree.
A dish is valid when all of these hold:

- the product has status `published` and a linked `MenuDish`
- both names are 1–120 characters after trimming
- the descriptions are both absent, or both 1–2,000 characters
- the product has exactly one variant
- that variant's calculated DKK price is positive, has at most two decimal
  places (checked exactly with `MathBN`, without a rounding tolerance) and
  includes tax
- the product is in a category of the same Restaurant that is not removed

A published product with only its single native title is therefore neither
counted nor shown. A sold-out dish is valid: it stays on the menu and counts.
Categories are ordered by `position`, dishes by `position` and then id.
Categories without a valid dish are left out for Customers.

### Verified against Medusa 2.22.4

- **One variant:** each dish is a product with one option value and one
  variant, with `manage_inventory: false`. Sold out is `MenuDish.is_sold_out`
  and never a stock quantity.
- **Price:** the price is read as the variant's `calculated_price` for the
  currency `dkk`, the amount a cart would charge. Medusa stores display units,
  so DKK 109.50 is `109.5`; nothing converts to or from øre.
- **Tax-inclusive DKK:** `ensureMenuCommerceSetupWorkflow` creates the price
  preference `currency_code = dkk` with `is_tax_inclusive: true`, or corrects
  an existing one. Medusa then treats DKK prices as including tax, so a menu
  price gains no VAT on top (ADR-0006). A DKK price that does not include tax
  is not a valid dish.
- **Sales channel:** dishes are sold through the dedicated channel **MTOGO
  menus**, which the same workflow creates. It is not bound to the storefront's
  publishable key, so Medusa's native `/store/products` and search never list
  dishes, and an inactive Restaurant's dishes stay hidden there too. The menu
  route does not depend on the key's channels. Ordering (#46) decides how a
  basket reaches this channel.
- **Shipping profile:** each dish gets the default shipping profile, which the
  workflow creates when the database has none.
- **Languages:** both languages are stored in explicit columns and returned
  together, as categories and the food catalogue do. The Translation Module
  stays disabled behind `MEDUSA_FF_TRANSLATION`; no locale parameter or header
  changes a menu read.

`medusa db:migrate` runs `src/migration-scripts/menu-commerce-setup.ts`, which
executes the workflow. It takes the `menu-commerce:setup` lock and repeating it
changes nothing. The menu seed runs it too, so an older database is corrected.

### Customer read

`readRestaurantMenuWorkflow` answers `GET /store/restaurants/{id}/menu`; the
API README holds the contract. An active Restaurant's menu is readable whether
it is Open or Closed, with the shared eligibility rule's
`receiving_new_orders` and `reason`. An inactive Restaurant answers
`restaurant_not_found`, exactly like an unknown one; Order reads do not go
through this route and are unaffected. Dish allergen declarations resolve
against the seeded catalogue on each read. Older dishes without declarations
report `unknown`; food labels report the seeded halal, chili and garlic labels and
default each to `unknown` when an older dish has no declaration. Photos remain `null`.

The read is fresh on every request but starts all its database reads at once
(#206): the Restaurant with its categories, the linked dishes with their
calculated prices, the Restaurant's dish photo records and its cover. Dishes
are read through the Restaurant-product link by Restaurant id, so they do not
wait for the Restaurant read; an inactive Restaurant is refused after both
finish. Only the published dishes' photo URLs are signed, and a photo that
cannot be signed leaves the dish without a photo. `readRestaurantWithMenu`,
used by basket review and the partner menu steps, reads the Restaurant and its
dishes the same way. The storefront memoizes `retrieveRestaurantMenu` with
React `cache()`, so the menu page and its metadata share one backend call per
render and the next request reads again.

Evidence: `src/workflows/menu/__tests__/published-menu.unit.spec.ts` (the
validity decision table), `src/workflows/menu/__tests__/read-menu.unit.spec.ts`
(the reads start together), `integration-tests/http/restaurant-menu.spec.ts`
(visible, closed and hidden states, the invalid single-title product, the
shared count, the commerce configuration through Admin and store APIs,
repeated setup and the workload) and `apps/storefront/e2e/restaurant-menu.spec.ts`
(the bilingual Customer journey).

### Public listing (#119)

`browseRestaurantsWorkflow` answers `GET /store/restaurants`, the Customer
homepage. `resolveBrowsingLocationStep` turns the selected postal code or
town into the registered codes through the postal-code module, refusing an
unknown code (`postal_code_unknown`) or town (`town_unknown`) so a failed
selection never widens to every Restaurant. `readPublicRestaurantsStep` reads
the active Restaurants with their delivery areas and keeps an explicit public
allowlist. The pure `matchDeliveryArea` rule lists the Restaurants whose
delivery area contains one of the location's codes, each once, with how many
of the codes they serve; the pickup address is never a delivery claim. Active
closed Restaurants stay listed with `restaurant_closed`; inactive ones are
absent, as their menus are. Nothing here mutates: location selection is a
browsing filter only.

Evidence: `src/workflows/restaurants/__tests__/delivery-area-match.unit.spec.ts`,
`integration-tests/http/restaurant-browsing.spec.ts` and
`apps/storefront/e2e/restaurant-browsing.spec.ts`.

### Cuisines (#279)

Each Restaurant has `cuisines`, a `text[]` column of codes from one fixed
bilingual list: `pizza`, `burger`, `sushi`, `asian`, `thai`, `indian`,
`italian`, `middle_eastern`, `mediterranean`, `latin_american`, `danish`,
`seafood`, `grill`, `vegetarian`, `african` and `cafe`. The names live in
`@dtc/i18n` (`CUISINE_CODES`, `CUISINE_NAMES`); the backend keeps the same
codes in `src/workflows/restaurants/cuisines.ts` to refuse anything else, so a
new cuisine is added in both places. A new Restaurant has none.

`changeRestaurantCuisinesStep` stores the choice once each, in the list's
order, and refuses a code outside the list with `restaurant_cuisine_unknown`;
its compensation restores the previous choice. Staff change their own through
`changeOwnRestaurantCuisinesWorkflow` (`src/workflows/restaurant-staff`) under
the Restaurant's lock, after the staff member is checked again; the demo seed
uses `setRestaurantCuisinesWorkflow`. The column sits on the Restaurant row, so
the public listing returns `cuisines` without another query, and the
homepage filters on it in the browser.

`seed-demo-cuisines.ts` (also run by the demo world seed) gives every staging
Restaurant its cuisines by name (`src/lib/demo-world/cuisines.ts`), keeping a
choice staff already made unless `DEMO_CUISINES_REPLACE=1` is set.

Evidence: `integration-tests/http/restaurant-browsing.spec.ts`,
`packages/i18n/src/__tests__/cuisines.unit.spec.ts` and
`apps/storefront/src/lib/util/__tests__/restaurant-filter.unit.spec.ts`.

### Description and public food rating (#284)

Each Restaurant has `description_da` and `description_en`, nullable plain text
of at most 160 characters; two database checks hold the limit. The rule lives
in `src/workflows/restaurants/description.ts`: `normalizeRestaurantDescription`
trims, turns blank into `null` and refuses more than 160 characters
(`restaurant_description_too_long`) or a line break
(`restaurant_description_invalid`), never cutting the text.
`changeRestaurantDescriptionStep` stores both and reports whether anything
changed; its compensation restores the previous texts. Staff change their own
through `changeOwnRestaurantDescriptionWorkflow` under the Restaurant's lock,
which records a real change as a `description_changed` history entry with the
staff member as the actor (billing reads only `activated` and `deactivated`
entries, so it is unaffected). The demo seed uses
`setRestaurantDescriptionWorkflow`.

Customers read `description` as `{ da, en }`: a language without its own text
shows the other one (`publicDescription`), and a Restaurant without either has
`null`. Next to it the menu and the homepage return `food_rating`, the average
of the food ratings of the last 12 months of handovers with its count, or
`null` below 10 ratings (`src/workflows/feedback/public-food-rating.ts`). It
uses the partner app's one-decimal rule and its `last_12_months` period, so
staff see the same number. The Feedback module answers it in one grouped
query, for one Restaurant on the menu and for all listed ones on the homepage.
Making each Restaurant's average public is recorded in the Feedback product
page.

`seed-demo-descriptions.ts` (also run by the demo world seed) gives every
staging Restaurant a Danish and English sentence by name
(`src/lib/demo-world/descriptions.ts`), keeping a description staff already
wrote unless `DEMO_DESCRIPTIONS_REPLACE=1` is set, so a rerun changes nothing.

Evidence: `src/workflows/restaurants/__tests__/description.unit.spec.ts`,
`src/workflows/feedback/__tests__/public-food-rating.unit.spec.ts`,
`src/lib/demo-world/__tests__/descriptions.unit.spec.ts`,
`integration-tests/http/restaurant-browsing.spec.ts` and
`packages/i18n/src/__tests__/restaurant-facts.unit.spec.ts`.

## Staff dish publication

`GET /partner/restaurants/{id}/dishes` reads the current published dishes for
current authorized staff, including while their Restaurant is inactive or
closed. `POST` creates a complete dish with this body:

```json
{
  "request_id": "a-client-generated-uuid",
  "category_id": "mcat_own-category",
  "name": { "da": "Dagens ret", "en": "Dish of the day" },
  "price": "95,50",
  "allergens": { "status": "unknown" },
  "food_labels": [
    { "food_label_id": "fl_halal", "state": "unknown" },
    { "food_label_id": "fl_chili", "state": "unknown" },
    { "food_label_id": "fl_garlic", "state": "unknown" }
  ]
}
```

Names are trimmed plain text, required in both languages and at most 120
characters each. Price is a positive display-unit DKK string with at most two
decimal places: `95`, `95,50` and `95.50` are accepted without rounding. It
includes VAT and delivery. Exactly one own, nonremoved category is required;
new dishes append. The response is `{ categories }`, with current bilingual
dishes, variants and inclusive prices. No draft, inventory, options, separate
publication or approval interface is exposed. The request must explicitly
choose unknown or supplied allergen information, and the optional photo is
absent, using the Customer placeholder. Supplied group and detail IDs are
validated against the seeded catalogue. Empty supplied lists require
`none_declared: true`.

Every request rechecks current staff access and Restaurant ownership. The
workflow takes the existing Restaurant lock, rechecks category ownership and
never changes activation or opening. Commerce writes use core-flows. A durable
`menu_dish_creation` row reserves `(restaurant_id, request_id)`, the normalized
creation input and original actor. Reusing an identity with changed input
returns `409 dish_retry_conflict`.

The operation's stable product handle locates interrupted work after a restart.
Uncommitted attempts are removed through the product deletion core-flow and
rebuilt on retry. Already committed dishes are returned without another write
or successful-change record. The dish content starts with
`publication_committed: false`; both Customer reads and activation readiness
exclude it. Only after product, variant, price and all three links exist does
one content-row update commit visibility together with the actor, time and
product resource in `successful_change`. Prior menu entries remain visible
through failed attempts. The visibility write is the final persistence action:
no response read follows it, and lock-release failures cannot trigger rollback.
A lost commit acknowledgement returns `503 dish_publication_uncertain` without
compensating potentially committed data; retry reconciles the persisted state.
Before that boundary normal workflow failures compensate product/content and
links. A category refusal is definitive and the form renews its operation
identity before allowing a replacement category. The synthetic seed uses committed content and retains
its existing fixtures.

Validation returns `400 dish_input_invalid`, `dish_allergens_invalid` for
invalid catalogue references or contradictory declarations; an unavailable/foreign category
or `dish_food_labels_invalid` for an incomplete/non-fixed halal, chili or garlic declaration.
returns `404 category_not_found`, and another Restaurant retains the existing
`404 restaurant_not_found` boundary. Revoked access returns
`403 staff_access_revoked`. An unexpectedly inconsistent committed product
returns `409 dish_recovery_required`. These codes are translated in
`@dtc/i18n`. The partner form retains validation failures. An uncertain submitted
operation is kept in browser session storage until checked successfully, with
its fields locked during reconciliation. The form is stored only after submission.
Leaving unsaved entries requires confirmation. Menu reads use `no-store`, and a
successful partner save revalidates `/menu`, so the next fetch is current.

Evidence: `menu-dishes.spec.ts` exercises HTTP validation, authorization,
publication, retries and interrupted creation; `restaurant-menu.spec.ts`
checks the real publication-to-readiness/Customer boundary. The partner browser
journey publishes a real dish and checks both languages in the Customer app.

### Editing a published dish (#107)

Authorized Restaurant staff edit both names, an optional complete bilingual
description, and the inclusive DKK price through
`POST /partner/restaurants/:id/dishes/:dish_id`. The body carries the displayed
`revision`, a stable `request_id`, both names, a nullable bilingual description
and a display-unit price string. Empty descriptions are represented by `null`;
both languages are otherwise required, plain text and at most 2,000 characters.

The Restaurant lock serializes edits. A stale revision returns `409 dish_stale`
and leaves the newer version intact. A retry with the same request identity and
normalized payload returns the committed version without another change;
changing that payload returns `409 dish_retry_conflict`. Ownership, authorization
and revocation are checked on every request, including reads.

The dish row stores a published price snapshot. Before the product update the
workflow pins the old price, so a Customer menu read keeps the old complete
version while Medusa's product workflow changes the native variant price.
The final dish-row update commits both languages, description, published price,
revision and actor/time/resource history together. On a failed acknowledgement,
the workflow reads the durable row: a committed revision is kept, while an
uncommitted revision restores the previous native price through the product
core-flow. A late failed write leaves the prior published menu, native price
and prior successful-change record visible. If reconciliation cannot be
confirmed, the API returns `503 dish_publication_uncertain` for retry.
The native price is updated before the published snapshot, so ordering can
detect a price change and require the Customer to review the basket before
payment. Existing Order snapshots are not edited.

### Marking a dish sold out or available (#108)

Authorized staff use the focused availability route documented in
`src/api/README.md`. The Restaurant lock, current staff authorization and
published menu ownership checks run before the write. The dish row atomically
changes `is_sold_out`, advances `revision`, and appends an actor/time/resource
entry to `availability_history`. A stale revision returns the current dish
without recording a successful change. Repeated requests with the same identity
reconcile against `successful_change`. The Customer's next menu read shows the
state; sold-out dishes still count for activation and do not change the
Restaurant's active or open state. There are no quantities or daily resets.

## Reordering and movement (#111)

`GET /partner/restaurants/{id}/menu-arrangement` returns all categories, including
empty ones, their published dishes and an opaque revision. Staff post one of
`categories` (the complete ordered category IDs), `dishes` (a category ID and its
complete ordered dish IDs), or `move` (dish, source and target IDs), with that
revision. The workflow takes the same Restaurant lock as creation, editing,
revocation and participation changes, rechecks staff access and ownership, then
validates the complete precondition before writing. Duplicate, missing or foreign
IDs are refused. A stale request returns `409 menu_order_stale` and the current
staff menu for review; it never reapplies an old intent automatically.

Category membership, positions, incremented revisions and attributed category
history commit in one Restaurant-module database transaction. A later write
failure rolls the entire move back. A move appends the same dish to its target
category without modifying its Product, variant, bilingual publication, price,
food declarations, photo or availability. Dish revisions change so old edit and
availability commands cannot overwrite the new arrangement. New dishes append
after the greatest saved position, including when a move left gaps. Customer
reads and readiness use the same category relation and saved positions, omit
empty categories and read without caching. Historical Orders are untouched.

Migration `Migration20261115153517` copies existing product-category membership
into the new local foreign key before link synchronization retires the former
category-product pivot. Unmapped interrupted or historical content keeps a null category and remains
invisible, as before. New publication and move workflows always assign a category. The product-to-dish and Restaurant-to-product links are preserved.
The HTTP dish suite covers saved ordering, stale state, simultaneous reorder/move,
foreign IDs, revoked staff, unchanged dish facts and transactional rollback.

Dish removal keeps the product and variant identities and preserves existing
Order snapshots. Under the Restaurant lock, the workflow checks the staff,
revision and published-menu readiness, then records the actor, time and
resource in the same atomic write that removes the dish from the menu. The dish
leaves its category and current menu; image assets are retained. A missing
identity on the next fresh menu read requires ordering consumers to request
Customer review before payment.

### Photo attachments (#113, #114)

`PhotoAttachment` holds the current Restaurant-owned dish photo or cover. The
partner endpoints `POST /partner/restaurants/:id/cover` and
`POST /partner/restaurants/:id/dishes/:dish_id/photo` accept a request UUID,
resource revision and base64 image. `DELETE` on either route accepts the UUID
and revision. Every action checks current staff access, ownership and the
revision under the Restaurant lock; stale changes return `photo_stale`.
An attach or removal holds `restaurant:{restaurant_id}` and then `photo-files`
(the key the cleanup job takes alone), one at a time through `executeInOrder`
(`src/workflows/shared/ordered-locks.ts`, #195), never both in one `execute`.
Successful responses contain the new revision and image URL (or null after
removal). Replacement processes and stores the image before atomically changing
the reference, revision, cleanup queue and actor/time history. A failed
replacement leaves the published reference intact.

`PhotoChange` records successful changes and request identities. `PhotoFile`
tracks pending uploads and files awaiting cleanup independently of the File
Module, which has no registry. The cleanup job runs every five minutes, waits
at least five minutes for pending uploads, checks references across both photo
kinds and retries failed deletions. It verifies provider deletion before
removing a queue entry, because the installed S3 provider can suppress errors.
No original bytes are published.

The local File Module provider stores development files in
`apps/backend/static` (relative to the repository root), outside `.medusa`
build output. They survive backend restarts and rebuilds and are ignored by
Git through `apps/backend/.gitignore`. Local development needs no Tigris
account or credentials. Medusa's local provider serves these files from
`/static`; its private-file mode does not create signed URLs, so use it only
for local development. Staging uses the private Tigris `mtogo` bucket via
Medusa's S3 provider. Set
`PHOTO_S3_FILE_URL=https://mtogo.t3.storage.dev`: Medusa uses this as an
unsigned upload-result URL, not as a public image URL. The photo registry
stores only validated, transformed WebP outputs. Customer and Partner reads
look up registered file IDs; staging issues one-hour presigned download URLs
and never exposes the stored unsigned URL. The guest Restaurant menu includes
the cover alongside dish photos. Missing or failed images use the name
placeholder. The staff menu arrangement also reads registered dish photos
without changing its ordering revision. The legacy `backend-static` volume remains mounted for existing
local-provider uploads, but new staging photos are in Tigris and need separate
backup and retention planning. Photos do not alter participation, opening,
price or historical Orders.

## Weekly opening hours (#273)

`OpeningHoursPeriod` stores a Restaurant's ISO weekday and opening and closing
minutes after Copenhagen midnight. A closing time before its opening belongs
to the next day; the period remains on its starting weekday. A day without
periods is closed and an empty week means manual opening. The pure
`validateOpeningHours` rule permits at most two non-overlapping periods per
day, including the Sunday-to-Monday boundary, with times in 15-minute steps.

The partner save takes the Restaurant lock and replaces the full week in one
transaction while conditionally incrementing `opening_hours_revision`. A
stale revision is refused. In the same workflow and under the same lock, the
saved hours apply at once (see below). The `opening_hours` feature flag is off
by default.

With the flag on, the Admin Restaurant detail returns the week as
`opening_hours` and Admin shows it read-only next to Open/Closed, with
past-midnight periods under the day they start (#276). History labels the
`opening_hours` actor "Opening hours".

The time rules live in `src/workflows/opening-hours/schedule.ts`, pure and
with `now` as an argument (#274): each period's opening and closing instants
on the Copenhagen clock (`copenhagenLocalInstant`: a time in the skipped
spring hour happens at 03:00, one in the repeated autumn hour at its first
occurrence), the scheduled state (opening inclusive, closing exclusive), the
next opening and the next change, where back-to-back periods across midnight
count as one opening. With the flag on, the store browse and menu reads add a
Restaurant's `opening_hours` and, while it is active and closed, its
`next_opening_at`, from the record they already load.

## Automatic opening and closing (#275)

`decideScheduledChange` in `schedule.ts` compares the latest boundary at or
before `now` (`latestBoundaryAtOrBefore`, looking back eight days) with the
Restaurant's latest History entry of `opened`, `closed`, `activated` or
`deactivated`; a description change does not count. Only a newer boundary
applies, so a change by hand or a reactivation lasts until the next boundary,
a boundary missed during downtime applies on the next run, and a second run
changes nothing. An opening never opens an inactive Restaurant, and the state
it is already in writes nothing.

A save keeps a change by hand in force too. Before it replaces the hours, the
save asks `changeByHandInForce` whether the latest of those entries was made
by a person with no boundary since. If so, the new hours do not apply at
once: the save sets `opening_hours_settled_at` to `now`, and
`decideScheduledChange` treats every boundary at or before it as settled. A
save at 12:30 that moves the opening to 12:15 therefore leaves a Restaurant
closed by hand at 12:00 closed until the next boundary.

Otherwise `applySavedOpeningHoursTo` gives the Restaurant the state the saved
hours say at once (`decideSavedHoursChange`), ignoring the changes the old
hours made after the latest boundary of the saved hours. Hours that closed the
Restaurant at 14:00 and are extended to 22:00 at 15:00 open it at once (#298).
A change by hand after that boundary, an activation included, still lasts
until the next boundary (spec decision 3, story 25), also when these are its
first hours: a Restaurant closed by hand at 11:30 while it had no hours stays
Closed when hours with an 11:00 opening are saved at 12:00. Saved hours never
open an inactive Restaurant.

`applyOpeningHoursWorkflow` (`src/workflows/opening-hours/apply.ts`) takes an
optional `now`. It decides every active Restaurant with hours in three reads,
then rereads and applies each one due under the Restaurant's lock, at most
`MAX_CHANGES_PER_TICK` (200) per run; one failing Restaurant is logged and
retried next run; failing the run instead would undo the changes already
made for the others. `applyScheduledChange` sets `is_open` and appends the
History entry in one transaction, conditional on the state it decided from:
`actor_type` `opening_hours`, the Restaurant's id as `actor_id`, "Opening
hours" as `actor_name`, and `now` as `occurred_at`. It emits no event. The
`apply-opening-hours` job runs it every minute, with no in-memory timer: the
first tick after a restart is the catch-up. With the flag off it changes
nothing and each Restaurant keeps its `is_open`; stored hours apply again on
the first run after the flag is turned on. Billing reads only `activated` and
`deactivated`, so the service fee's active days are unchanged.

The partner Restaurant read adds `next_change` (`nextChangeOf`): the next
closing while open, or the next opening while closed and active, skipping
boundaries that leave it as it is.
