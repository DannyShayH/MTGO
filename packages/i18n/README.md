# @dtc/i18n

`PASSWORD_RECOVERY_TEXT[locale]` supplies the Restaurant staff and Delivery
agent recovery forms, validation messages and neutral confirmation (#250).

Danish and English text shared by the MTOGO apps. The partner app takes all of
its text from here; the storefront registration and sign-in forms use
`CUSTOMER_AUTH[locale]` for text and stable account error codes (issue #84).
Other storefront surfaces can move their text here later (ADR-0017).

- `resolveLocale({ chosen, acceptLanguage })` picks `da` or `en`: a remembered
  choice first, then the browser's `Accept-Language` in quality order, then
  Danish.
- `MESSAGES[locale].text` holds interface text. `MESSAGES[locale].codes` holds
  the text for each code the API or the app reports, such as
  `staff_access_revoked`. The API returns codes, never sentences (ADR-0018), so a
  new code gets a Danish and an English text here.

`ORDER_TEXT[locale]` supplies the partner Orders workspace (#140): views,
states, deadline lines, empty, failure and not-found text, and the Accept
(#142), Start preparing and Ready for pickup (#146) actions with their recorded
milestone lines. `ORDER_ACTION_ERRORS[locale]` has a text for each code in
`ORDER_ACTION_ERROR_CODES` that an Order action can be refused with.
`formatOrderTime(iso, locale)` shows a backend timestamp on the Copenhagen
clock, whatever the server's time zone. `formatOrderDateTime` adds the date and
`formatOrderDayTime` the day and month. All three write the time with a colon
in both languages (`13:05`), so every time on a page reads the same (#307).

`CUSTOMER_ORDER_DETAIL_TEXT[locale]` supplies the Customer's Order page: the
cancellation and refund outcome (#143) and the Cancel action before
acceptance (#145) with its confirmation, pending and notice text. A refusal
reads `cancel_refused_{code}` for each code in `CUSTOMER_CANCEL_ERROR_CODES`;
`customerCancelErrorCode(value)` allowlists a backend code and maps anything
else to `unknown_error`, so backend text never reaches the Customer.
The food-progress timeline (#147) reads `step_{key}`, `step_{status}`,
`now_{state}` and the `progress_*` freshness texts.
After a recorded delivery, the tracking indicator reads Fulfilled (Leveret in
Danish); coordinates are displayed to four decimal places and the reported
location accuracy in whole metres. For coarse or unknown accuracy, the
coordinates are labelled as the centre of an approximate area. The map retains
the measured coordinates and accuracy.
The partner new-Order alert (#149) reads `arrival_*` in `ORDER_TEXT` for the
banner and the New mark, and `sound_*` for the opt-in sound switch and its
refusal line.
`foodProgressSteps(progress)` turns the Customer's progress read into the
timeline's steps: the reached stage is `current`, earlier ones `completed` with
their recorded times and later ones `upcoming` without a time. A cancelled
Order keeps only the stages it really reached and ends in a `cancelled` step at
its `effective_at`.
`arrivalEstimateText(estimate, locale)` gives the Arrival estimate line shown
beside that timeline, never as a step of it (#307): "Forventet ankomst
18:35–18:50" / "Estimated arrival 18:35–18:50", written by `formatOrderTime`
like the timeline's times, or "Intet ankomstestimat lige nu" / "No arrival
estimate available right now". After the window, it shows "Det tager længere
end forventet" / "Taking longer than estimated" without times (#309). It returns `null`, so no line, when the read
has no estimate or none applies.

`DELIVERY_AGENT_TEXT[locale]` supplies the Delivery agent's phone screens:
available and current work, the pickup (#160) and handover (#161) confirmation
steps, and the completed-delivery history list and detail. A refused claim,
pickup or handover reads `DELIVERY_CLAIM_ERRORS`, `DELIVERY_PICKUP_ERRORS` or
`DELIVERY_HANDOVER_ERRORS[locale]`. These hold a text for each code in the
matching `*_ERROR_CODES`. `isDeliveryClaimErrorCode`,
`isDeliveryPickupErrorCode` and `isDeliveryHandoverErrorCode` allowlist a
backend code before the screen shows it.

`MENU_TEXT[locale]` supplies the partner Menu reference workspace, including
loading and recovery messages. Allergen and food-label names/descriptions come
from the backend catalogue in both languages; this package does not duplicate
that reference data.

The package has no build step: apps import its TypeScript source and Next.js
transpiles it (`transpilePackages`). Packages never import apps, and apps never
import each other (`npm run arch`).

Tests use Node's built-in runner, which runs TypeScript directly:

```bash
cd packages/i18n && npm test
```

Customer language (#85): the storefront uses `resolveLocale` for signed-out
resolution (remembered choice, browser preference, Danish). Registration saves
that language as Customer `metadata.preferred_language`. After sign-in, a valid
saved account preference wins over the browser choice through the shared
`resolveCustomerLocale(preferredLanguage, browserLocale)` rule. Accounts without a saved
preference adopt the current resolved browser language on their next sign-in.
Explicit account changes persist before the browser cookie is updated. The
account language form and its pending, success and failure text use
`CUSTOMER_AUTH`. Existing Order language stays independent.

`CATEGORY_TEXT[locale]` supplies category forms, validation and revision recovery
text for the partner Menu workspace. `isCategoryErrorCode` allowlists structured
API codes before the interface maps them to translated messages.
`CATEGORY_SUGGESTIONS` lists common bilingual menu categories, and
`remainingCategorySuggestions` hides those already on a menu by either name.

`CUSTOMER_MENU_TEXT[locale]` supplies the storefront's Restaurant menu page:
open and closed status, sold out, unknown allergen information and the empty,
not-found and failure states. `formatDkk(amount, locale)` formats a menu price
in kroner as the design brief shows it (`129,00 kr.`, `DKK 129.00`).

`CUSTOMER_HOME_TEXT[locale]` supplies the storefront homepage (#119): the
location search, its choices and lookup states, the selected location, the
Restaurant cards' status and delivery-coverage text, and the empty, refused
and failed listing states. `CUSTOMER_NAVIGATION_TEXT[locale]` supplies the
Customer header, side menu and footer.

`CUISINE_CODES` is the fixed cuisine list a Restaurant chooses from (#279), in
the homepage chip order; `CUISINE_NAMES[locale]` names each code, and
`CUISINE_TEXT[locale]` holds the chip row's and the partner app's text.
`isCuisineCode` allowlists a code and `orderCuisines(codes)` keeps known codes
once each in the list's order. The backend mirrors the codes in
`apps/backend/src/workflows/restaurants/cuisines.ts`; add a cuisine in both.

`createReviewedCheckout` creates the versioned, immutable checkout handoff used
by Feature #46. `isReviewedCheckout` validates untrusted cart metadata, while
`reviewedCheckoutMatchesCart` ensures the reviewed Customer, email and shipping
facts still match the cart before completion. The contract includes the
Customer-owned destination, Order contact details, Order language and review
timestamp; it is intentionally separate from the later paid-Order model.

`DELIVERY_AGENT_TEXT` includes the bilingual provisional Bonus points page,
its calculation reasons and the empty, failed and unavailable states (#236),
and the month-so-far estimate, delivery count, per-delivery amount and "no
Bonus pool so far" texts (#237). `formatBonusPoints` shows exact Bonus points
with two decimals in the reader's language, formatted from the decimal string
(#240).

`OPENING_HOURS_TEXT[locale]` supplies the partner weekly-hours editor and its
field-level validation and stale-save messages (#273).

`CUSTOMER_OPENING_HOURS_TEXT[locale]` supplies the Customer's opening hours
(#274). `nextOpeningText(locale, at, now)` gives a closed Restaurant's card
line: "Åbner kl. 11:00" / "Opens at 11:00" later today, otherwise with the
weekday ("Åbner onsdag kl. 11:00"). `todaysHoursText` gives the menu header's
line for today, and `openingHoursWeek` the seven days from Monday for "Se
åbningstider" / "See opening hours", with past-midnight periods under the day
they start. All read the Copenhagen clock, whatever the server's time zone.

`SCHEDULED_DELIVERY_TEXT` supplies the checkout choice and requested-time
label in Danish and English: the two options with their hints (`asapHint`,
`laterHint`) and the label of the time list (`timeLabel`). Its `staleTime` names a requested time that no
longer qualifies, for example after placement refused it with
`requested_delivery_time_unavailable`, and tells the Customer to choose a new
time or as soon as possible, or to continue with as soon as possible when no other time is
left today. `formatRequestedDelivery` displays the Copenhagen
time with “today” on the same local date and the actual date thereafter.
Reviewed checkout version 2 carries the optional
requested delivery instant; version 1 remains valid for as-soon-as-possible
Orders.
`formatRequestedDeliveryLine(instant, locale, now)` gives the partner app's
line for a Scheduled Order (#302): "Ønsket levering: i dag kl. 18:30" /
"Requested delivery: today 18:30". It is the Customer's Requested delivery
time, never worded as an arrival or preparation time.

Customer tracking (#335) labels the Agent's distance as approximate straight-line
kilometres to the delivery address. Coordinates use four decimal places from the
permitted location sample in an expandable GPS section. Last-update and accuracy
cards explain the sample in plain language; the map's freshness labels still apply.
