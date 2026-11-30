---
title: Demonstrating agent bonuses
description: How the demo world shows a carried-loss month, a finalized month with awards and the provisional month (issue 242).
---

Agent bonuses (Feature #53) rely on monthly finalization on the 8th and on a
month of history, so they cannot be shown with live activity alone. The
[demo world](/MTGO/quality/staging-deployment/#seed-the-demo-world) seed
(#258) supplies that history, and #242 shapes it so that both bonus journeys
can be shown on any date. The rules are in the
[specification](/MTGO/product/agent-bonuses-spec/).

## What the seed provides

- **Two finalized months and the provisional month.** The window starts one
  month before the latest month due for finalization. From the 8th that is
  the two previous months and the current month. From the 1st to the 7th the
  window starts one month earlier, so that two months are already due. When
  the history is complete, the seed runs the finalization workflow itself,
  just as the daily job would. The due months are therefore finalized as soon
  as the seed finishes, and the months after them stay provisional.
- **A Carried loss.** A storm on the 17th to the 19th of the oldest month
  left few agents able to ride. Many Orders the Restaurants had started
  cooking passed the claim deadline and were cancelled, and MTOGO credited
  the food to the Restaurants. The seed converts storm deliveries into these
  cancellations until the month's MTOGO-funded compensation exceeds its
  commission by about 30% of that commission. That month finalizes with no
  pool and a Carried loss of about DKK 5,500–7,000 at full scale. The next
  month earns the loss back and finalizes with a pool, Bonus awards and a
  retained remainder.
- **Varied deliveries.** Grønt & Godt opens at 06:00 and delivers breakfast
  from 07:00, so agents have early pickups (from about 06:40 to 09:00).
  Shuk Falafel stays open until 23:30, so
  agents have late pickups (from 21:00). Most pickups fall between these
  hours. About 55% of deliveries are rated; agent ratings vary by agent around
  4–5, with some lower ones. The 25 agents work full-time, part-time, evening
  and weekend shifts, so their volumes differ.
- **Realistic, reproducible and identifiable data.** The Customers,
  Restaurants, menus and Orders are the demo world's: real-looking people at
  Copenhagen addresses, priced menus, and Orders placed and completed through
  the real workflows. Every seeded Order carries `demo_world_258` in its
  metadata.

## Finalized months stay as stored

A finalized month never changes. A rerun therefore keeps every seeded Order
in a finalized Bonus month as it is and creates no new Orders there, even
where the plan now differs. A Carried loss appears only when the storm month
was not finalized before the seed ran. Use a fresh local or disposable
database, or a staging database that has not finalized those months yet. If
the storm month was finalized without a Carried loss, the seed says so.

Bonus months start with the earliest month holding a #52 finance fact. On a
database where another seed left finance facts before the window, those
earlier months finalize first; the storm month still leaves its Carried loss
if it was not finalized yet. On a long-lived database the window moves on
each month, so the storm month drops out of the window after two or three
months, although it stays finalized on the Admin page. Reseed a fresh
database to show the journey again.

The daily job runs at 00:05 UTC, so do not run a first seed across that time
on a database it would finalize.

## The journey

Turn on the flag: `MTOGO_FF_AGENT_BONUS=true` for the backend. The partner
app and the Admin follow it. The seed's last log lines name the months, each
month's pool or Carried loss, and a Delivery agent to sign in as: the
largest award in the latest finalized month among agents with an early or
late pickup that month. The log names the agent but not their email; find
it under **Delivery agents** in the Admin. All logins use
`DEMO_WORLD_PASSWORD`.

1. **Operator, Medusa Admin, Agent bonuses.** Sign in as the demo operator.
   The storm month is finalized with compensation above its commission, no
   pool and a Carried loss out. The next month is finalized with that
   Carried loss in, a positive balance, a pool, the total awarded and the
   retained remainder. Open it to see each agent's deliveries, points and
   award. The current month, and on the 1st to the 7th the previous month
   too, is provisional and calculated when read. Both finalized months show
   "Finalized late", truthfully: the seed finalized them when it ran, after
   their 8th.
2. **Delivery agent, partner app, Bonus.** Sign in as the agent the log
   names and open **Bonus** from the delivery workspace. The current month is
   provisional, with amounts marked "≈". The finalized month shows the same
   award the operator saw, explained per delivery: handover date, Order
   reference, food value, pickup time with the early or late multiplier, the
   rating multiplier (never the stars), points and amount. The storm month
   shows that there was no pool, and "Final awards this year" adds up the
   finalized awards.

`npx medusa exec ./src/scripts/check-demo-world.ts` also checks that every
month already due is finalized, that the storm month finalized with no pool
and a Carried loss, and that the month after it finalized with a pool and
Bonus awards. It lists each month's pool, awards and retained remainder, or
its Carried loss. A storm month finalized without a Carried loss fails the
check, unless it was finalized before it became the window's oldest month,
as the daily job does on a long-lived database. Then the check only warns:
reseed a fresh database to show the journey.
