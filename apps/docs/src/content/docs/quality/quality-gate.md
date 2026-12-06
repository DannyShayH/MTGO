---
title: Quality gate to main
description: Every check a change passes from the first commit until it lands on main, and what runs after.
---

A change reaches `main` only through the ready flow. Before that, each commit
and each push runs a fast set of checks. After the merge, SonarQube and the
staging deployment check the delivered commit. This page shows all three steps
in one place. The checks are defined in `.insitu.yml`, `.githooks/pre-commit`
and the workflows in `.github/workflows/`. If this page and those files
disagree, the files are right; fix the page.

## The whole flow

```mermaid
flowchart TD
  subgraph local["On your machine"]
    edit["Edit on the issue branch"] --> checks["Local checks<br/>lint · test:affected --coverage<br/>npm test in changed packages"]
    checks --> manual["Manual test of the issue"]
    manual --> wrapup["gh wrapup"]
    wrapup --> hook{{"pre-commit hook<br/>trunk-worthy"}}
  end

  hook --> dev{{"wrapup workflow on GitHub<br/>trunk-worthy again"}}
  dev --> deliver["gh deliver<br/>one commit on ready/&lt;nr&gt;"]

  subgraph ready["Ready flow: all four must pass"]
    backend["Backend<br/>trunk-worthy · ESLint<br/>module integration tests"]
    shards["Coverage shards 1–3<br/>unit + HTTP integration<br/>latency checks"] --> gate["Coverage threshold 80%"]
    shards -.-> latency["Latency summary<br/>information only"]
    apps["Applications<br/>production builds<br/>affected Playwright journeys"]
    docs["Docs<br/>Vitest · astro check<br/>build · link check"]
  end

  deliver --> backend & shards & apps & docs
  backend & gate & apps & docs --> merge(["main fast-forwarded<br/>issue closed"])

  subgraph after["After the merge"]
    sonar{{"SonarQube Cloud<br/>quality gate<br/>a failure gets a fix issue"}}
    staging["Docs site and staging<br/>deployment"]
  end

  merge --> sonar & staging
```

Every box blocks the next step: a failed check stops the change where it is,
and you fix it on the issue branch (see [when a check fails](#when-a-check-fails)).
The latency checks are tests inside the coverage shards, so a missed response
time blocks the merge like a failing test (see
[latency checks](#latency-checks-and-their-measurements)). A dashed arrow leads
to a report that never blocks. The checks after the merge no longer block
`main`: a failed SonarQube gate gets a fix issue. Hexagons are the automatic
checks people meet most often.

## What runs where

| Stage                       | Trigger                                                                                                   | Checks                                                                                                                                                                                                | Blocks `main`?    |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Local checks                | You, before `gh wrapup`                                                                                   | `npm run lint`, `test:affected -- --coverage` in `apps/backend`, `npm test` in each changed `packages/*`, the manual test from the issue                                                              | By agreement      |
| `trunk-worthy`              | Every commit (pre-commit hook)                                                                            | Prettier, cspell, markdownlint, ESLint, backend unit tests, coverage-tool tests, shared package and partner app tests, one React copy per Next.js app, architecture rules, ShellCheck                 | Yes, no commit    |
| `trunk-worthy` again        | Every push to an issue branch (`on_dev`)                                                                  | The same checks on a clean GitHub runner, so nothing depends on your machine                                                                                                                          | Yes, red branch   |
| Ready: backend              | Push to `ready/*` (`gh deliver`)                                                                          | `trunk-worthy`, ESLint, backend module integration tests against PostgreSQL                                                                                                                           | Yes               |
| Ready: coverage             | Push to `ready/*`                                                                                         | Backend unit and HTTP integration tests in three Jest shards, including the [latency checks](#latency-checks-and-their-measurements), merged and held to the [80% threshold](/MTGO/quality/coverage/) | Yes               |
| Ready: applications         | Push to `ready/*`                                                                                         | Browser-test selection tests, production builds of backend, admin, storefront and partner app, affected Playwright journeys ([details](/MTGO/quality/browser-verification/))                          | Yes               |
| Ready: docs                 | Push to `ready/*`                                                                                         | Live board collection, Vitest, `astro check`, site build with dead-link check, base-path link check, no board token in the output                                                                     | Yes               |
| Merge to trunk              | All four ready jobs pass                                                                                  | Fast-forwards `main` to the delivered commit and closes the issue                                                                                                                                     | This is the merge |
| SonarQube Cloud             | Push to `main`                                                                                            | [Static analysis](/MTGO/quality/static-analysis/) with the coverage from the ready flow; the job fails when the quality gate fails                                                                    | No, it runs after |
| Docs and staging deployment | Push to `main`                                                                                            | Publishes the docs site built by the ready flow; once `STAGING_DEPLOY_ENABLED` is set, builds images and deploys to [staging](/MTGO/quality/staging-deployment/) with a smoke check                   | No, it runs after |
| Dependency verification     | A change to `package.json`, the lockfile, CI files, `scripts/verify-*` or the storefront Playwright setup | [Dependency checks](/MTGO/quality/dependency-security/) on the issue branch, including application builds and browser journeys                                                                        | Red branch        |

## What wrapup checks and what ready adds

`gh wrapup` commits and pushes, so it runs `trunk-worthy` twice: in the
pre-commit hook on your machine and in the wrapup workflow on GitHub. Those
checks need no database and no build, so they stay fast. Backend HTTP and
module integration tests, coverage, application builds, browser journeys and
the docs build need PostgreSQL, Chromium or minutes of build time. The ready flow runs them for every change after `gh deliver`; dependency verification also runs the coverage shards and gate, builds and browser journeys on an issue branch when dependencies or CI files change. That is why AGENTS.md asks for
`test:affected` locally: it runs the specs a change touches, so a red ready run
is rare.

## Why coverage runs in three shards

The backend unit and HTTP integration tests, with coverage, are the slowest
part of the ready flow. Each HTTP spec boots its own Medusa app (about 1.5 GB)
on its own test database. A GitHub runner has 4 CPUs and 16 GB, which fits
three Jest workers next to PostgreSQL; a fourth worker starves the database
and the specs' latency checks fail.

So the ready flow splits the suite over three runners at once with Jest's
`--shard` option. Every spec runs exactly once. Each shard uploads only its raw
coverage data and applies no threshold, because one third of the tests cannot
cover the whole backend.

The split follows how long each spec takes, not Jest's default, which hashes
the paths into three equal counts. That default gave one ready run 3.5, 5.3
and 8.2 minutes of tests, so the slowest shard set the pace. The coverage run's
test sequencer (`apps/backend/integration-tests/duration-sequencer.mjs`) puts
the longest specs first, each onto the least loaded shard
(`scripts/coverage-shards.mjs`). It reads each spec's duration from
`apps/backend/integration-tests/spec-durations.json`. A spec not listed there
is estimated from its number of tests: about 12 s to boot plus 2.6 s per test
for an HTTP spec, 2 s for a unit spec.

Every shard uploads its full test log (kept 14 days), which holds each spec's
duration. When the shards drift apart, refresh the durations from the last
successful ready run and commit the file:

```bash
node scripts/coverage-shards.mjs refresh
```

More Jest workers per shard do not help: the fourth worker starves
PostgreSQL. A fourth shard would save about a minute and a half more, but adds
a runner with its own two minutes of setup.

The **coverage threshold** job then downloads the three reports, merges them
into one, and applies the [80% threshold](/MTGO/quality/coverage/) to the
whole backend, as if one runner had run every test. The merged report is the
coverage SonarQube reads after the merge. If any shard fails, the other shards
stop and the gate does not run, so a delivery cannot pass on partial coverage.

Locally you never run shards: `test:affected -- --coverage` runs only the specs
your change touches.

## Latency checks and their measurements

The latency checks are enforced. Each one is an assertion in an HTTP spec, so a
miss fails the spec and its coverage shard, and the delivery does not reach
`main`. They run wherever the spec runs: in the ready flow, in dependency
verification, and locally when `test:affected` selects the spec.

| Specs                                                                                                                                                       | Workload                                                | Enforced limit                 | ADR-0014 target                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `restaurant-menu`, `customer-auth`, `customer-order-progress`, `partner-orders`, `delivery-assignment`, `delivery-location`, `operator-feedback-statistics` | Twenty simultaneous journeys                            | 95% of the requests within 2 s | The same                                                                                                                                      |
| `partner-order-placement` (#317)                                                                                                                            | Twenty simultaneous Customers each complete a paid cart | Every submission within 10 s   | Every submission within 5 s, once #326 makes placement fast enough ([details](/MTGO/quality/browser-verification/#order-submission-workload)) |

Each check also records its measurements with `recordLatency`
(`apps/backend/src/lib/latency-report.ts`, #320): requests, p50, p95, maximum
and the share within 1 s, 1.5 s, 2 s and 5 s (the submission target). In the ready flow every shard uploads
them as a `latency-report-*` artifact (kept 30 days), even when the shard
failed. The **Latency checks summary** job writes them as a table on the run's
summary page. These figures are information only: the summary job never fails a
delivery. The pass or fail comes from each check's own limit in the table above.

To see what a stricter limit would have done over recent deliveries, run:

```bash
node scripts/latency-report.mjs history 15
```

It prints, per workload, the p95 range over the last fifteen ready runs and
how many runs would have failed at 1 s, 1.5 s, 2 s and 5 s. Use it, together with
the staging Droplet measurements (#316), before agreeing a stricter target in
ADR-0014. The CI figures are pessimistic for a single server, because three
Jest workers share each 4-CPU runner with PostgreSQL. Locally,
`LATENCY_REPORT_DIR` is not set, so the checks write no report file; they still
log their figures and still fail when a limit is missed.

## When a check fails

- **Before delivery** (hook or wrapup workflow): fix the cause on the issue
  branch and run `gh wrapup` again. Never skip the hook with `--no-verify`.
- **In the ready flow:** `main` does not change and the issue stays in Delivery
  Initiated. Read the failed job, fix it on the issue branch, run `gh wrapup`,
  then `gh deliver` again.
- **SonarQube after the merge:** the change is already on `main`. Open a fix
  issue straight away, as described in
  [static analysis](/MTGO/quality/static-analysis/).

See the [test inventory](/MTGO/quality/test-inventory/) for how many tests of
each kind the gate runs, and the
[Definition of Done](/MTGO/way-of-working/definition-of-done/) for what else a
change needs besides green checks.
