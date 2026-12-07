---
title: Customer accounts and delivery details
description: Feature 45 discovery decisions, existing starter capabilities and acceptance examples.
---

Discovery [#69](https://github.com/DannyShayH/MTGO/issues/69) refines [Feature #45](https://github.com/DannyShayH/MTGO/issues/45). Interview questions Q1–Q24 and final confirmation Q25 were agreed on 12 November 2026. The team confirmed shared understanding and explicitly invoked the specification step. The [Feature specification](/MTGO/product/customer-accounts-spec/) synthesizes this discovery. This page does not claim implemented or verified behavior.

## Agreed journey

- Customers create their own accounts with email and password, reusing Medusa Customer and Auth. Social login, sign-in without a password and operator-created Customer accounts are outside this Feature.
- Visitors can browse and build a basket before signing in. Entering checkout requires sign-in or registration, preserves the basket and returns the Customer to checkout. The API must also reject signed-out Order submission.
- A Customer can keep multiple saved delivery addresses with one optional default, or enter a one-time destination without saving it. A complete destination is needed before ordering, rather than during registration.
- Danish and English can be selected before sign-in. Before sign-in, use a remembered choice, then browser preference, then Danish. After sign-in, use the account preference and keep it across devices. Checkout confirms the language recorded with the Order for its notifications. Later preference changes apply to future Orders.
- An Order remains owned by the Customer who placed it. Customer-to-Customer Order transfers are outside the MVP. Remove the starter transfer journey and prevent its API from bypassing that rule.
- Email verification is required before entering checkout. Verification preserves the basket and supports resending when a link expires; browsing remains public.
- Forgotten-password recovery belongs to this Feature. Send an expiring, single-use reset link, show the same request confirmation whether the account exists or not, and require sign-in after reset. Use the same recovery flow for password changes instead of a second password editor.
- Registration requires only email and password. Before ordering, require the Customer's name, reachable phone number, street and house number, Danish postal code and city. Apartment and floor details are optional. Use the confirmed phone for SMS and delivery contact. Ordering for a separate recipient is outside the MVP.
- Customers can edit their name, phone, saved addresses, language and login email. Changing login email requires the current password and verification of the new address. Until confirmation succeeds, the old email continues working. An expired link, unavailable email or failed update leaves the original account usable. Successful completion changes both sign-in and profile email, preserves the Customer's Orders and saved details, and sends a notification to the old address. Access to the old mailbox is not required. Self-service account deletion is deferred to later refinement.
- The account overview shows how much of the profile is filled in: email, first and last name, mobile number and at least one saved address, each a quarter. Until all four are there, a "Gør din profil færdig" / "Finish your profile" card lists them with a check or an "Add" link to the page that fills them in, and it disappears at 100%. A default billing address is not required, since billing follows the delivery address unless the Customer chooses otherwise.
- On sign-in to an existing account, its saved language wins over a different signed-out choice. Changing language afterward updates the account preference. A new account keeps the language chosen during registration.
- Checkout keeps its reviewed destination copy. Editing or deleting an address-book entry in another tab does not silently change checkout; selecting an updated address requires review. Deleting the default address leaves no default instead of choosing another automatically.
- Session expiry preserves the basket for sign-in recovery. Explicit sign-out clears this browser's access to the Customer's basket and private details, so the next person starts fresh. If basket transfer fails after sign-in, retain the basket and offer retry before checkout continues.
- Successful password reset or login-email change invalidates existing Customer sessions across devices and requires fresh sign-in with the updated credentials. Preserve the basket for recovery without allowing an old session to retain private access. Customer credential changes leave any Restaurant staff or MTOGO operator access unaffected.
- Verification, password-reset and email-change messages use a private test mailbox for the demonstrable MVP. Exercise the actual links, expiry, resending and delivery failures through captured messages; never expose recovery links publicly or bypass verification. Real outbound email is deferred. This explicitly extends the mocked-service boundary in [ADR-0004](/MTGO/architecture/decisions/0004-website-mvp-with-mocked-external-services/).
- Confirming a phone means the Customer reviews it at checkout; SMS ownership verification is outside the MVP. Require a valid mobile-number format with a country code, accepting international numbers for deliveries in Denmark. Format validation does not prove ownership or guarantee an answer. Explain its delivery-contact and status-message use.
- Require complete Danish delivery details without an external address-verification service: name, street and house number, four-digit postal code and city, with apartment/floor optional. Show clear errors and retain entered values. Feature #46 separately checks the Restaurant serves the postal code before payment.
- Each Order preserves the Customer name and phone reviewed at checkout, alongside its destination and language. Later account edits affect future Orders and do not silently redirect an active Order's SMS or delivery contact. Active-Order corrections belong to the separately defined operator process.
- Provide a paginated list of the Customer's own Orders, newest first, with reference, date, Restaurant, total and current status. Basic details preserve purchased items and confirmed delivery information. Include empty and failed-loading states. The later timeline Feature adds progress events. Ownership checks also apply to direct API requests and shared links.
- A basket preserved after session expiry remains recoverable only by its original Customer. If a different Customer signs in on that browser, they start fresh and receive none of the original Customer's basket or delivery details. An anonymous visitor's basket can still follow that visitor through registration or sign-in.
- Manual account recovery after losing both the password and mailbox access is outside the MVP. A Customer who still knows their password can use the agreed email-change flow without access to the old mailbox. Creating another account does not transfer the original Orders.
- Verification, password-reset and email-change messages use the account's saved language when generated, independently of historical Order language. Initial registration uses the language selected during registration. Signed-out recovery confirmations remain neutral about whether an account exists.
- Failed security-email delivery preserves the last usable account state and allows retry. Failed verification delivery keeps checkout locked; failed reset delivery leaves the existing password usable; failed new-address confirmation leaves the old login working. If an email change completes but notification to the old address fails, keep the change effective and retain that notification for retry and operator attention.

The underlying access, destination-history and language-history rules remain those in [ADR-0005](/MTGO/architecture/decisions/0005-single-restaurant-orders-and-historical-facts/), [ADR-0008](/MTGO/architecture/decisions/0008-role-boundaries-and-restaurant-activation/) and [ADR-0013](/MTGO/architecture/decisions/0013-order-timeline-and-independent-notification-delivery/).

## Refined stories

- As a visitor, I can browse and build a basket, then sign in or create my personal Customer account when entering checkout, keeping my selected food.
- As a Customer, I can manage saved delivery addresses or enter a one-time destination, so I confirm where each Order should go.
- As a Customer, I can choose Danish or English and keep that preference across devices, while each Order retains its confirmed communication language.
- As a Customer, I can access my own account details and Orders, while another Customer cannot gain ownership of my Orders through a transfer.
- As a Customer, I can verify my email, recover a forgotten password and change my login email while keeping my personal account and Orders.
- As a Customer, I can review my own Order history and purchased details without another Customer, Restaurant staff member or Delivery agent gaining access to my account history.
- As a Customer, I can review the phone and destination used for this Order, knowing later profile edits will not silently change an ongoing delivery.
- As a Customer, I can resume my preserved basket after signing back in without another person on the same browser gaining access to it.
- As a Customer, I can retry failed security-email delivery in my account language while the last usable account state remains intact.

## Acceptance examples

| Example                                                                                                           | Required outcome                                                                                                                     |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A signed-out visitor chooses food and enters checkout                                                             | Ask them to sign in or register; keep their basket and return them to checkout afterward.                                            |
| A signed-out caller attempts Order submission through the API                                                     | Reject submission; a hidden checkout button is insufficient enforcement.                                                             |
| A Customer enters a one-time destination                                                                          | Use it for the reviewed Order without automatically adding it to saved delivery addresses.                                           |
| A Customer edits or deletes a saved address used for an existing Order                                            | Preserve the existing Order's confirmed destination.                                                                                 |
| A Customer changes language after placing an Order                                                                | Preserve that Order's recorded communication language; use the new preference for future Orders.                                     |
| A Customer attempts to transfer an Order to another account                                                       | Do not permit the transfer through either the storefront or the API.                                                                 |
| A verification link expires before the Customer enters checkout                                                   | Keep checkout unavailable, preserve the basket and offer a new verification link.                                                    |
| A reset is requested for an existing or unknown email                                                             | Show the same request confirmation; an existing account can receive an expiring, single-use reset link.                              |
| A password reset link is used successfully                                                                        | Require sign-in with the new password; the link cannot be used again.                                                                |
| A Customer registers without a name, phone or address                                                             | Allow registration, then require the delivery/contact details before ordering.                                                       |
| An existing Customer chooses English while signed out but has Danish saved                                        | Use Danish after sign-in; a subsequent explicit English choice updates the account preference.                                       |
| A Customer edits or deletes a saved address in another tab during checkout                                        | Keep the destination already reviewed in checkout; require review if the Customer selects an updated address.                        |
| A Customer deletes their default address                                                                          | Leave no default instead of selecting another address automatically.                                                                 |
| A Customer's session expires before submission                                                                    | Preserve the basket and require sign-in before checkout can continue.                                                                |
| A Customer explicitly signs out on a shared device                                                                | Clear this browser's access to their basket and private details; the next visitor starts fresh.                                      |
| Basket transfer fails after sign-in                                                                               | Retain the basket and offer retry before continuing checkout.                                                                        |
| A Customer requests a login-email change                                                                          | Require their current password and verification at the new email; keep the old login until completion.                               |
| The email-change link expires, the new email is unavailable or the update fails                                   | Keep the original account usable with its existing login, Orders and saved details.                                                  |
| A login-email change completes                                                                                    | Use the new email for sign-in and profile, preserve Customer ownership and notify the old address without requiring access to it.    |
| A password reset or login-email change succeeds while another device is signed in                                 | Reject the old Customer session on that device; require fresh sign-in and preserve the basket for authorized recovery.               |
| The same person also has Restaurant staff or MTOGO operator access                                                | Customer credential changes and Customer session invalidation leave that other access unaffected.                                    |
| A verification, reset or email-change message is exercised in the MVP                                             | Deliver it to the private test mailbox and demonstrate success, expiry, resend and delivery failure without a public token shortcut. |
| A Customer supplies an international mobile number for a Danish destination                                       | Accept a valid country-code format, explain its use and let the Customer review it without an SMS ownership challenge.               |
| Required delivery details are missing or the Danish postal-code format is invalid                                 | Show clear validation errors and retain entered values; no external address-verification service is required.                        |
| A Customer changes their name or phone while an Order is being prepared                                           | Preserve the Order's confirmed contact details and status-message destination; use the new account details for future Orders.        |
| A Customer opens their Order history                                                                              | Show a paginated newest-first list and basic details, with appropriate empty and failed-loading states.                              |
| Another Customer, Restaurant staff member or Delivery agent follows an account Order-detail link or calls its API | Deny access to that Customer history/detail endpoint; separate role-authorized operational views remain governed by ADR-0008.        |
| Anna's session expires and Ben signs in on the same browser                                                       | Start Ben with a fresh basket and none of Anna's delivery details; Anna's preserved basket remains recoverable only by Anna.         |
| An anonymous visitor registers or signs in with a basket                                                          | Preserve that visitor's basket through the agreed sign-in journey without treating another Customer's preserved basket as anonymous. |
| A Customer loses both their password and access to their mailbox                                                  | Manual recovery is outside the MVP; creating another account does not transfer their original Orders.                                |
| A Customer has lost mailbox access but still knows their password                                                 | Allow the agreed email-change flow with current-password confirmation and verification of the new mailbox.                           |
| An existing Customer requests a security message after changing their preferred language                          | Generate the message in the account's saved language, independently of an earlier Order's language.                                  |
| A visitor registers in English without an existing account preference                                             | Generate the initial verification message in English.                                                                                |
| Verification-email delivery fails                                                                                 | Keep checkout locked, preserve the basket and offer retry without bypassing verification.                                            |
| Password-reset-email delivery fails                                                                               | Leave the existing password usable and allow retry while preserving the neutral signed-out confirmation.                             |
| New-address confirmation delivery fails                                                                           | Keep the old login working and allow retry.                                                                                          |
| An email change completes but notification to the old address fails                                               | Keep the new login effective and retain the failed notification for retry and operator attention.                                    |

## Agreed acceptance evidence

The later implementation must demonstrate the complete account journey in Danish and English, including keyboard operation, validation and recovery failures, cross-account isolation and rejection of revoked Customer sessions. Exercise direct API calls as well as storefront interactions, including wrong-owner IDs, attempted Order transfers and old-token refresh attempts. Verify that Customer security changes leave Restaurant staff and MTOGO operator access unaffected.

Verify Order-history pagination and detail access with synthetic accounts and Orders representing multiple owners and enough Orders to span pages. Apply the shared exercise target of 95% of requests completing within two seconds under twenty simultaneous journeys to account-history/detail reads. Record the workload, synthetic data, environment and results; this is an acceptance target, not a claim of measured performance. The full reporting-scale dataset remains with the reporting Features, and the paid-Order submission target remains with Feature #46.

Demonstrate preservation of confirmed destination, contact details and language through the later ordering integration. Failed security-email delivery, token expiry, resend and successful recovery must be observable through the private test mailbox. These acceptance examples guide later tests and do not replace the team's separate specification and work-item steps.

## Existing capabilities and gaps

Source inspection on 12 November 2026; these findings are not browser or HTTP verification. The installed Customer and Auth package documentation and root JS SDK documentation were read before assessing reuse.

| Area                       | Existing source evidence                                                                                                                                                                                                                           | Reuse, change or add                                                                                                                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer and Auth          | Installed `apps/backend/node_modules/@medusajs/{customer,auth}/AGENTS.md` describes Customer records, saved addresses, email/password identities, verification and reset capabilities. Auth identities and Customer records are separate concepts. | Reuse built-in Customer and Auth rather than adding a replacement account module. Implement the agreed verification, recovery, private email capture, login-email change and session-invalidation behavior. |
| Registration and sign-in   | `apps/storefront/src/lib/data/customer.ts` contains registration, sign-in, conditional email verification, Customer creation, authentication-cookie handling and cart transfer after sign-in.                                                      | Reuse the flow; verify failures, return-to-checkout behavior and basket ownership before claiming the agreed journey works.                                                                                 |
| Saved addresses            | The same data file contains address creation, update and deletion; the account area has an address book.                                                                                                                                           | Reuse built-in address storage and forms; refine validation and default behavior.                                                                                                                           |
| Checkout access            | `apps/storefront/src/modules/checkout/templates/checkout-form/index.tsx` accepts a nullable Customer; the review component does not itself require a Customer.                                                                                     | Add and verify the agreed checkout and API submission enforcement. Installed completion middleware also lacks the required Customer authentication; see the findings below.                                 |
| Password and email editing | Account components `profile-password` and `profile-email` contain placeholders; the email action can report success without saving.                                                                                                                | Do not present these as working capabilities. Implement the agreed reset flow and changeable login email; replace the placeholders.                                                                         |
| Language                   | `apps/storefront/src/lib/data/locale-actions.ts` remembers a locale cookie and updates an existing cart's locale. `packages/i18n/README.md` documents remembered choice, browser preference, then Danish.                                          | Reuse the shared locale rule; add account persistence and confirm historical Order-language handling. Cart locale alone does not prove the full journey.                                                    |
| Bilingual interface        | Registration and checkout components contain hard-coded English starter text.                                                                                                                                                                      | Adapt the Customer journey to shared Danish/English messages.                                                                                                                                               |
| Order transfers            | `apps/storefront/src/lib/data/orders.ts` exposes transfer request, acceptance and rejection actions; account components include a transfer-request form.                                                                                           | Remove or disable this capability consistently with the agreed ownership rule, including API enforcement.                                                                                                   |
| Order history              | `apps/storefront/src/lib/data/orders.ts` already requests Orders with `limit`, `offset` and `order: "-created_at"`, and retrieves individual Order details.                                                                                        | Reuse the list/detail actions, verify pagination and empty/error states, adapt Restaurant/current-status presentation and enforce owner access in the API.                                                  |

### Further installed-source findings

- `apps/backend/node_modules/@medusajs/medusa/dist/api/store/orders/[id]/route.js` deliberately permits Order retrieval using the Order ID without authenticating its owner. That built-in behavior conflicts with ADR-0008 and must be secured; protecting the account list alone is insufficient.
- The installed `api/store/carts/middlewares.js` completion entry does not require Customer authentication. The storefront's `placeOrder` in `src/lib/data/cart.ts` also proceeds with whatever auth headers are available. Enforce signed-in, verified Customer ownership at the submission boundary and test direct API calls.
- The installed Customer-address route in `api/store/customers/me/addresses/[address_id]/route.js` scopes reads and mutation validation to the authenticated `customer_id`. Reuse it and verify that another Customer's address ID cannot be used.
- Customer profile updates in `api/store/customers/me/route.js` run `updateCustomersWorkflow`. The installed email/password provider in `apps/backend/node_modules/@medusajs/auth-emailpass/dist/services/emailpass.js` identifies a login by its `entity_id`; its provider-update implementation changes a password, not the login identifier. Changing only `Customer.email` does not establish the required login-email change. The later specification must cover both records, duplicate-email handling, verification and failure recovery without replacing the Customer or losing Order ownership.
- `apps/backend/medusa-config.ts` requires email verification for the isolated Customer provider with a 15-minute token lifetime. The verification subscriber runs a workflow that records the actual verification link through Medusa's notification module; the disposable-only `/store/test-mailboxes` route reads captured messages for browser verification and is unavailable unless `E2E_DISPOSABLE=1`. A configured disposable recipient makes delivery failure deterministic while the Customer remains unverified and checkout stays locked; signing in again retries delivery.
- Installed `@medusajs/auth/AGENTS.md` separates Auth identities from the HTTP layer's JWT/session issuance, allows multiple actor links in `app_metadata`, and documents provider-identity uniqueness on `(entity_id, provider)`. The starter's registration action also accommodates an existing identity such as an operator's email. These are warning signs for role isolation, not proof that Customer-only credential changes work. The later specification must demonstrate that a Customer change cannot alter another actor's login, recovery, verification or sessions.
- The installed email/password provider's `update` method changes the password hash. The HTTP token-refresh route in `apps/backend/node_modules/@medusajs/medusa/dist/api/auth/token/refresh/route.js` can issue a new token from an existing authenticated request. Neither finding establishes cross-device revocation. The later specification must cover rejection of old Customer tokens, refresh attempts and sessions after reset/email change; clearing the current browser cookie is insufficient evidence.
- Installed `@medusajs/order/AGENTS.md` describes Order-owned addresses and a stable `customer_id`; `dist/models/order.js` also contains an Order email and metadata. This provides reuse candidates for historical facts, but source inspection alone does not prove that the confirmed name, phone and Order language survive later Customer/address changes. Demonstrate that behavior through the later ordering integration, keeping ownership tied to the Customer rather than a mutable email.

The [recipe compatibility review](https://github.com/DannyShayH/MTGO/blob/1e6bb32fc756a980ec9c8a1d7ef2d78703d4380b/apps/docs/src/content/docs/architecture/restaurant-recipe-review.md) remains the starting point. Keep the installed Medusa version and reuse commerce workflows. Feature #46 must receive an authenticated, verified Customer and the confirmed destination, contact phone and language; it owns the later payment and paid-Order journey.

## Optional location-based language

At the team's explicit request, [issue #83](https://github.com/DannyShayH/MTGO/issues/83) captures a separate **Could have**: suggest a preferred language from the Customer's current location, editable in settings. It does not block the baseline language journey. The location source, mapping and fallback need later refinement; an explicit setting takes precedence and existing Order language remains historical.

## Discovery confirmation

All product questions Q1–Q24 are answered. The team confirmed shared understanding in Q25 on 12 November 2026 and explicitly invoked the specification step. The agreed outcome is personal Customer accounts with verified checkout access, isolated basket recovery, editable saved details and login email, bilingual preferences and security messages, preserved Order facts, and private own-Order history. The private test mailbox exercises real security links and delivery failures within the MVP's mocked-service boundary.

Real outbound email, manual recovery after losing both password and mailbox access, SMS ownership verification, external address verification, self-service account deletion and Customer-to-Customer Order transfers remain outside this MVP. Location-based language stays in the separate Could have issue #83. Payment and Order placement remain with Feature #46; progress events remain with the later timeline Feature.

No product disagreement remains parked. The [Feature specification](/MTGO/product/customer-accounts-spec/) records the agreed contracts and testing seams. Work-item creation remains a separate step for the team to invoke. Feature #45 stays open until its business outcome and required work items are delivered and accepted.

## Implementation follow-up

The specification's behavioral contracts still need implementation design and evidence. In particular, resolve role-isolated identity changes, consistent updates to Customer and login records, duplicate-email races, interrupted/repeated confirmations, invalidation of superseded security links, and Customer-session revocation across devices. Do not claim these follow automatically from the installed APIs. Document exact validation rules, token lifetimes and resend/abuse controls in the relevant implementation work items while preserving the specified journeys.

Feature #45 owns account access, saved details, preferences and the own-Order history surface. Feature #46 consumes the authenticated, verified Customer and the reviewed destination, contact details and language, and demonstrates their preservation when placing an Order. The later timeline Feature supplies business progress events. Their integration must preserve the agreed rules without claiming those later capabilities are already delivered.

Related: [Customer ordering](/MTGO/product/customer-ordering/), [domain model](/MTGO/product/domain-model/) and [shared product acceptance](/MTGO/quality/product-acceptance/).

## Account language

Issue [#85](https://github.com/DannyShayH/MTGO/issues/85) adds the account language
journey. Before sign-in, the storefront chooses the remembered language, then the
browser preference, then Danish. The sign-in language selector remembers explicit
choices across visits. Registration saves its language with the Customer.

After sign-in, the saved account language takes precedence. The Profile page
shows a keyboard-operable Danish/English selector and save button, with translated
pending, success and failure states. A later sign-in on another browser restores
the saved preference even when that browser remembers another language. Older
accounts without a preference adopt the resolved browser language at sign-in.

The existing Customer API exposes `metadata.preferred_language` for later
security-message generation. Order language is historical and is never rewritten
by a preference change. HTTP coverage verifies supported values, invalid input,
wrong-owner and wrong-role refusals, persistence and preserved Order language;
Playwright covers browser fallbacks, remembered choices, registration, account
settings and another-device sign-in.

## Order detail access

A signed-in Customer can open only Orders owned by their Customer account. An Order ID or link does not authorize access; signed-out, other-Customer and other-role Store API requests are refused. The detail page displays the purchased items and the Order's recorded delivery address and contact in Danish or English. Order reads are not shared through a storefront cache.

The starter Order transfer pages and Store transfer operations are disabled, as are the Admin transfer operations. Admin Order views retain their existing authorization. To demonstrate the owner journey before paid ordering is available, create a synthetic Customer and region in a disposable environment, then run `DEMO_ORDER_CUSTOMER_ID=<customer-id> DEMO_ORDER_REGION_ID=<region-id> npm exec medusa exec ./src/scripts/seed-demo-order.ts` from `apps/backend`. Sign in as that Customer to open the synthetic Order. Re-running the script does not create a duplicate for that Customer.

### Synthetic Order history contract

Until paid ordering is implemented, synthetic Orders use Medusa's Order
workflow, the owning `customer_id`, and `metadata.restaurant_name` as the
Restaurant name snapshot. The history list reads Medusa's Order `status`,
`display_id`, `created_at`, `total` and `currency_code`; the detail retains the
Order's own items and shipping address. If a legacy Order has no Restaurant
snapshot, the interface says so. The later paid-ordering integration must write
this snapshot when placing the Order. This contract does not represent the
later Restaurant fulfilment timeline.

On 16 November 2026, the local HTTP integration runner used a disposable
PostgreSQL 16 database on loopback, Node 24.22.3 and a 12-vCPU devcontainer.
Twelve synthetic Orders belonged to one Customer; a second Customer had none.
Twenty concurrent journeys each fetched the first ten-order page and one Order
detail. The measured 95th percentile for the combined two requests was 1,853 ms.
This is an exercise-scale observation, not a reporting-scale capacity claim.
Verified email-change ownership remains dependent on issues #92 and #93.
