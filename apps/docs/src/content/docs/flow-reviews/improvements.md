---
title: What we improved
description: The problems that slowed us down from week 45 to week 49, what we changed, and what the numbers showed afterwards.
sidebar:
  order: -999998
---

We improved the process in the same way as the product: someone hit a problem,
it became an issue on the board, and the fix was delivered through the same gate
as everything else. This page collects those changes and checks them against the
numbers, including the ones that did not get better.

## The short version

- **Fewer deliveries are stopped.** The ready flow rejected 30% of the runs in
  week 46 and 13% in week 49, with the same or stricter checks.
- **The browser tests stopped failing.** They were part of 24 failed runs in
  week 46 and none in week 49.
- **The ready flow still got slower**, from about 5 to 11 minutes, because the
  test suite grew faster than we could speed it up.

## Five weeks in numbers

| Measure                                        | w45 | w46 |  w47 |  w48 |  w49 |
| ---------------------------------------------- | --: | --: | ---: | ---: | ---: |
| Work items completed                           |  15 |  67 |   58 |   79 |   60 |
| Ready runs                                     |  18 |  96 |   78 |   99 |   68 |
| Ready runs that failed                         |   3 |  29 |   22 |   18 |    9 |
| Share that failed                              | 17% | 30% |  28% |  18% |  13% |
| Failed runs involving builds and browser tests | n/a |  24 |    6 |    3 |    0 |
| Median length of a successful run, minutes     | 2.9 | 5.2 |  7.0 |  8.5 | 11.3 |
| Median machine time in that run, minutes       | 2.8 | 9.3 | 17.4 | 30.0 | 38.9 |
| Backend HTTP test files at the end of the week |   0 |  18 |   39 |   55 |   62 |

From week 46 to week 49 the machine time in a run grew four times, but the
waiting time only doubled. The difference is the parallel jobs described below.

## What we changed and what happened

| When      | Problem                                                                    | Change                                                                                                                                                                                      | Result                                                                            |
| --------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 12 Nov    | The ready flow ran the HTTP tests twice and every check one after another  | [#97](https://github.com/DannyShayH/MTGO/issues/97): parallel jobs and no duplicate run                                                                                                     | **7.8 to 4.4 minutes** (median of the ten successful runs before and after)       |
| 12 Nov    | The devcontainer used so much memory that it froze WSL                     | [#100](https://github.com/DannyShayH/MTGO/issues/100): heavy editor tools became optional                                                                                                   | About 1.9 GB less for the SonarQube extension alone                               |
| 12 Nov    | The storefront crashed on `main` because it loaded the wrong React version | [#82](https://github.com/DannyShayH/MTGO/issues/82): fixed, plus a check on every commit                                                                                                    | The same mistake is now caught before it is committed                             |
| 14 Nov    | Developers waited 10–20 minutes for local tests that GitHub ran again      | [#116](https://github.com/DannyShayH/MTGO/issues/116): run only the affected tests locally                                                                                                  | Not measured                                                                      |
| 19 Nov    | Local checks could take 25 minutes and run out of memory                   | [#185](https://github.com/DannyShayH/MTGO/issues/185): fewer tests per change, and three parallel coverage jobs in the ready flow                                                           | **7.3 to 6.3 minutes** in the ready flow                                          |
| 19 Nov    | A drop in test coverage was first found late in the ready flow             | [#186](https://github.com/DannyShayH/MTGO/issues/186): check coverage of the changed files locally                                                                                          | Not measured                                                                      |
| 23–25 Nov | Publishing the docs site failed eight times from 20 to 25 November         | [#207](https://github.com/DannyShayH/MTGO/issues/207) and [#245](https://github.com/DannyShayH/MTGO/issues/245): retry until the files are ready                                            | **No failures since**                                                             |
| 23 Nov    | Four issues stood in Done but were still open                              | All four were closed the day after the [week 47 page](/MTGO/flow-reviews/2026-w47/) pointed them out                                                                                        | **4 to 0** of those issues                                                        |
| 24 Nov    | The product owner asked for Feature flags                                  | [ADR-0022](/MTGO/architecture/decisions/0022-default-off-feature-flags-separate-release-from-deployment/), first used the same day in [#218](https://github.com/DannyShayH/MTGO/issues/218) | Four Features released behind a flag, and all four flags removed after acceptance |
| 4 Dec     | The three coverage jobs were uneven, so two waited for the slowest         | [#315](https://github.com/DannyShayH/MTGO/issues/315): split the tests by how long they take                                                                                                | **12.3 to 11.1 minutes**                                                          |

Before and after are medians of ten runs. Other changes landed in the same days,
so they show what happened after a change, not proof that it was the only cause.

## What did not get better

- **The ready flow is slow again.** #97 aimed at 3–3.5 minutes and reached 4.4.
  It is now about 11, because every Feature adds tests.
- **SonarQube turns `main` red after the merge.** Our Free plan analyses only
  `main`, so [the gate cannot run earlier](/MTGO/quality/static-analysis/#decision-the-quality-gate-stays-post-delivery).
  Week 48 had no SonarQube failures in 80 runs, but week 49 had 14 in 60.
- **The same rule caught us three times.** A sort without a compare function
  failed the gate in the backend ([#80](https://github.com/DannyShayH/MTGO/issues/80)),
  the scripts ([#188](https://github.com/DannyShayH/MTGO/issues/188)) and the
  storefront ([#296](https://github.com/DannyShayH/MTGO/issues/296)). The backend
  and scripts now check it locally. The storefront and partner app do not.
- **We raised the WIP limits.** Ready went from 5 to 10 on 17 November and In
  Progress from 3 to 5 on 29 November, both as part of other work items (#150
  and #248). We did not record why.

## How we counted

Ready runs come from the `on_ready.yml` workflow on GitHub Actions, read on
6 December 2026 and, for the rest of week 49, on 16 December. Weeks run Monday
to Sunday in Copenhagen time. A run's length is from start to last update, for successful runs that
were not rerun. Failed runs include a few where the merge itself failed rather
than a check. Work items come from the [flow metrics](/MTGO/flow-metrics/).
