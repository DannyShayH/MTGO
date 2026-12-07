---
title: Product acceptance and FURPS
description: Agreed cross-cutting acceptance rules and exercise validation targets for MTOGO Features.
---

Agreed on 11 November 2026 in the issue #10 business review. These requirements apply to the relevant [Feature stories](/MTGO/product/feature-backlog-proposal/) and their eventual work items. They describe required behavior and evidence; Feature grills choose implementation and test setup. The application has not yet been verified against these targets.

| Area                   | Agreed requirement                                                                                                                                                                                                        | Where it is demonstrated                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Functionality          | Follow the shared glossary, accepted business rules, role boundaries and responsibility/refund rules.                                                                                                                     | Each Feature's user stories and business-rule acceptance examples, linked to the relevant ADRs.                   |
| Usability              | Support Danish and English, show accurate timeline progress, preserve Customer review when prices/availability change, and distinguish provisional from final financial information.                                      | Menu, checkout, timeline, feedback and financial journeys for the relevant actor.                                 |
| Reliability            | Preserve paid Orders, responsibilities and financial history across restarts; recover expired deadlines; repeated submissions and competing claims preserve the no-duplicate-payment and single-agent guarantees.         | Recovery and concurrent-action examples in ordering, preparation, delivery and operator handling.                 |
| Reliability and access | Enforce ownership, retain reasoned correction history, and keep failed payments/refunds/notifications visible until resolved.                                                                                             | Unauthorized cross-party attempts, corrections and unresolved-failure journeys.                                   |
| Performance            | Twenty simultaneous user journeys; ordinary browsing/status requests within two seconds for 95% of requests; submission within five seconds with an immediately responding mock payment provider.                         | Relevant browsing, status and checkout evidence under the explicitly stated exercise workload.                    |
| Performance and growth | Verify management and financial reporting with 100 synthetic Customers and 500 Orders, using realistic people, purchases and coherent histories.                                                                          | Fees/statements, bonus calculations where relevant and management reporting, with stated populations and periods. |
| Supportability         | Every Feature needs user stories refined with an agent before implementation, acceptance examples, linked ADRs and current documentation. Changes to business rules require explicit agreement and documentation updates. | Feature brief, later Feature grill, spec/work-item traceability and delivered evidence.                           |
| Extensibility boundary | Complaint management is outside the current project; future capability must be addable without replacing the agreed core concepts and history.                                                                            | Later Feature design follows the existing module-isolation rules and records meaningful trade-offs.               |

## Droplet evidence

The reporting reads' timings on the staging Droplet (#315, #316, #327),
measured on 5 December 2026 with release `43191e01`, and Operations and
Earnings again on 6 December with release `9ba87f7d` after #330 and #328. The Droplet has 1 shared
vCPU, 2 GB, a 768 MB backend limit and the finance jobs in the same process,
unlike the CI and devcontainer runs the pages also record. Each run is twenty
simultaneous journeys on staging's own data with the 100-Customer, 500-Order
population seeded into it (the data decision and commands are in the
[staging runbook](/MTGO/quality/staging-deployment/#reporting-reads-performance-checks)).

**Only Operations has met the target on the Droplet, on a warm backend.** The
table links each read's follow-up issue; #329 and #331 are still open.

| Read                                       | Droplet result                                                                   | Within 2 s | p95 ms | Follow-up                                             |
| ------------------------------------------ | -------------------------------------------------------------------------------- | ---------: | -----: | ----------------------------------------------------- |
| Partner and Admin Operations (#264)        | [Met when warm](/MTGO/product/operations-performance/#after-330)                 |     100.0% |  1,520 | [#330](https://github.com/DannyShayH/MTGO/issues/330) |
| Partner and Admin statements (#235)        | [Missed](/MTGO/product/restaurant-statement-population/#droplet-evidence)        |      78.5% |  3,467 | [#331](https://github.com/DannyShayH/MTGO/issues/331) |
| Agent Bonus and Admin Agent bonuses (#243) | [Missed](/MTGO/quality/agent-bonus-performance/#droplet-evidence)                |      17.6% | 10,979 | [#329](https://github.com/DannyShayH/MTGO/issues/329) |
| Admin Earnings (#315)                      | [Missed, none failed](/MTGO/quality/earnings-performance/#the-droplet-after-328) |      80.0% |  2,404 | [#328](https://github.com/DannyShayH/MTGO/issues/328) |

Order submission (#317) has its own target: every one of twenty simultaneous
submissions within five seconds, each placing exactly one paid Order, with
the mock payment provider answering at once. The Droplet run used the
demo-world Restaurant Addis Café and cancelled its Orders afterwards (command
in the
[staging runbook](/MTGO/quality/staging-deployment/#order-submission-check)).
The target is missed on the devcontainer and CI too (p95 6.7 s, see
[browser verification](/MTGO/quality/browser-verification/#order-submission-workload)).
On the Droplet every submission took 20.5 to 21.2 seconds: the twenty queue
and finish together, so the backend spent about 1 s on each (21 s for
twenty), against about 0.3 s on the devcontainer. #326 has since made
placement cheaper, the Droplet has not been measured again, and
[#333](https://github.com/DannyShayH/MTGO/issues/333) enforces the five
seconds in the ready flow.

| Workload                | Droplet result | Within 5 s | p50 ms | p95 ms | Max ms | One Order each | Follow-up                                             |
| ----------------------- | -------------- | ---------: | -----: | -----: | -----: | -------------- | ----------------------------------------------------- |
| Order submission (#317) | Missed         |       0.0% | 20,810 | 21,151 | 21,161 | Yes, 20 of 20  | [#326](https://github.com/DannyShayH/MTGO/issues/326) |

**A bigger Droplet alone would not meet the targets.** The backend serves
requests on one Node.js thread, so more vCPUs help only with more backend
processes, and a faster CPU would at best bring staging to the devcontainer's
figures, where submission still misses five seconds. The follow-up issues
fix the cost in code first. Running the finance jobs in their own worker gave
Operations no reliable gain (#330).

These exercise baselines are testable assumptions to revisit with evidence, rather than production service guarantees. Discovery #223, Q19, revised the shared reporting dataset on 24 November 2026 from 50,000 Customers and 200,000 Orders to 100 synthetic Customers and 500 Orders. The assignment's growth figures remain context; this smaller dataset does not establish that future capacity. Concurrency and response-time targets remain.

The bonus policy bounds award funding after refunds and MTOGO food losses; actual profitability remains unproven because salary and operating-cost figures are not supplied.

The [Definition of Done](/MTGO/way-of-working/definition-of-done/) and [way of working](/MTGO/way-of-working/how-we-work/) retain their existing review status. This page does not approve unrelated issue #9 policies. Existing deployment, coverage, static-analysis and logging work remains in its original issues; applicable requirements will be traced through Feature parents and their later vertical work items.

See [ADR-0014](/MTGO/architecture/decisions/0014-durable-business-state-and-auditable-corrections/) for the reliability and validation baseline, and the [domain model](/MTGO/product/domain-model/) for business rules.
