---
title: Application build verification
description: Backend, admin, storefront and partner app production builds required before merge.
---

Every delivery runs `application-builds` in the TakT `ready-applications` wave before
merging to `main`. It builds the Medusa backend and admin, then the Next.js
storefront and the Next.js partner app, using the repository's npm/Turbo
commands. It then runs the required
[browser journeys](/MTGO/quality/browser-verification/) against all of them. Backend compilation errors,
storefront TypeScript errors and bundling failures fail delivery. Next.js performs
its normal TypeScript check; `ignoreBuildErrors` is not enabled.

The storefront maps `@medusajs/types` to its declared local dependency in
`tsconfig.json`. The npm workspace install hoists the Medusa SDK to the repository
root, while the response types live under the storefront. The mapping keeps SDK
response types available in clean CI installs as well as development containers.

Dependency verification runs lint and backend module tests, backend coverage,
application verification and documentation as separate GitHub Actions jobs.
These stages mirror the `ready-checks` wave. Backend coverage runs as three
shards and a threshold gate, through the same reusable workflow
(`.github/workflows/backend-coverage.yml`) as the ready flow, so no single job
runs the whole backend suite. Application output streams directly to the job log so a
stalled build or browser journey can be located. The standalone Admin development
check exits after its assertions and Vite/workspace cleanup, because the bundler
can retain process handles. A 30-second timeout makes a future lifecycle failure
fail verification rather than hold the CI runner indefinitely.

The existing lint, coverage, module and HTTP integration tests, architecture rules,
docs tests, docs type check, docs build and link checks still apply. Ready runs
its jobs in parallel; all of them must succeed before `merge-to-trunk` can run.

| Job                           | Insitu wave                   | Checks and evidence                                                                                            |
| ----------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Backend                       | `ready-backend`               | Full `trunk-worthy` verification, lint and module integration tests; PostgreSQL                                |
| Backend coverage shards (3)   | `ready-backend-coverage-<n>`  | A third of the unit and HTTP specs each, with coverage and no threshold; PostgreSQL; shard coverage artifact   |
| Backend coverage threshold    | `ready-backend-coverage-gate` | Merges the shards and applies the unchanged global thresholds; SHA-named LCOV artifact                         |
| Frontend and package coverage | `ready-frontend-coverage`     | Storefront, partner app and package tests with Node's coverage, no threshold; SHA-named LCOV artifact          |
| Applications                  | `ready-applications`          | Production builds and browser tests; PostgreSQL and Chromium; browser reports                                  |
| Docs                          | `ready-docs`                  | Board collection, docs tests, type check, build and link checks, token leakage check; SHA-named Pages artifact |

Each wave reports its own check statuses. Only the backend job repeats the full
`trunk-worthy` verification; its failure still prevents merging. Each job prepares
its own runner. HTTP suites run once, through the coverage shards; `integration-http` remains
in the inventory for local use. Docs can upload their artifact while the other
jobs run, but neither artifact allows a merge until every job succeeds.
Deploy on `main` publishes the same docs artifact and imports the Ready LCOV reports into
[SonarQube Cloud](/MTGO/quality/static-analysis/) without rerunning tests.

`gh insitu run ready-checks` remains the single local command for all ready checks,
with disposable PostgreSQL and Chromium available. Preview it with
`gh insitu run ready-checks --plan`. The aggregate has the same checks as the three
CI waves; keep their check lists in sync. `trunk-worthy` runs separately as the
pre-commit gate.

## Delivery timing

Issue [#97](https://github.com/DannyShayH/MTGO/issues/97) records the baseline:
Ready run `43220674537` took about 7.5 minutes, with about 80 seconds of setup
and 355 seconds of sequential checks. Deploy took 3–4 minutes. The target is
Ready within four minutes, with roughly 1–1.5 minutes for Deploy. These are
targets, not measured results for the new layout.

After delivering #97 and one later issue, record the Ready and Deploy run links,
total durations, per-job durations and setup times in #97. Confirm that Pages
deployed and Sonar analyzed the delivered SHA with imported coverage. These
measurements require the human-run delivery; local checks cannot establish
GitHub-hosted runner timings.

## Local commands

With dependencies installed and your local application configuration available:

```bash
npm run build -- --filter=@dtc/backend
npm run build -- --filter=@dtc/storefront
npm run build -- --filter=@dtc/partner
```

The partner app needs no running backend to build: it renders every page on
request and calls the backend only from its server side, through
`MEDUSA_BACKEND_URL`.

The storefront needs a running backend and a valid publishable key linked to its
sales channel. With `NEXT_PUBLIC_BASE_URL` configured, Next.js generates static output for
`/sitemap.xml`, which reads regions, products, categories and collections. A build
with an unreachable backend fails at that page. Do not substitute a fake key.

To reproduce the CI sequence, run `npm ci`, install Chromium as described in
[browser verification](/MTGO/quality/browser-verification/), start a **disposable
PostgreSQL 16 database**, and set the variables
below in the process environment. Then run:

```bash
npm run verify:applications
```

This command first creates a temporary source snapshot without developer `.env`
files. It runs migrations, including the initial data seed, against
`DATABASE_URL`. Use only a disposable database; do not point it at a shared store.
The script builds the backend/admin, migrates and seeds the database, exports the
seed's real publishable key to a temporary file, starts the compiled backend,
checks `/health` and an authenticated `/store/regions` request, and builds the
storefront and the partner app. It starts the storefront and runs its browser
journeys, then starts the partner app and runs its journeys, then stops all
servers and removes the snapshot and temporary key/log files on exit.
Ports 9000, 8000 and 8100 must be free. On failure it prints the backend log to help diagnosis.
The script needs Bash, curl and `setsid` (available on the Ubuntu CI runner).

## Isolated CI variables

The ready job uses a throwaway PostgreSQL service. None of these values comes from
production secrets or developer environment files. It does not create committed
environment files. Build initialization uses the installed Medusa CLI's
`db:migrate` and `exec` commands, including the existing initial seed.

| Variable                                               | CI value or source                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                         | `postgres://postgres:postgres@localhost:5432/medusa_ci_build`                                                                  |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`     | `localhost`, `5432`, `postgres`, `postgres`; existing integration test settings                                                |
| `JWT_SECRET`, `COOKIE_SECRET`                          | Public CI-only strings defined in the ready workflow                                                                           |
| `STORE_CORS`                                           | `http://localhost:8000`                                                                                                        |
| `ADMIN_CORS`                                           | `http://localhost:9000`                                                                                                        |
| `AUTH_CORS`                                            | `http://localhost:8000,http://localhost:9000`                                                                                  |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL`                       | `http://localhost:9000`                                                                                                        |
| `NEXT_PUBLIC_BASE_URL`                                 | `http://localhost:8000`                                                                                                        |
| `NEXT_PUBLIC_DEFAULT_REGION`                           | `dk`, included in the initial seed                                                                                             |
| `MEDUSA_BACKEND_URL`                                   | Set by the verification script to `NEXT_PUBLIC_MEDUSA_BACKEND_URL`, for the partner app's server side                          |
| `PARTNER_BASE_URL`                                     | `http://localhost:8100` unless set                                                                                             |
| `PARTNER_PUBLIC_URL`                                   | Set by the verification script to `PARTNER_BASE_URL`, so invite links copied in Admin point to the partner app                 |
| `SEED_STAFF_EMAIL`, `SEED_STAFF_PASSWORD`              | Set by the verification script: a random `@example.test` email and a CI-only password for the seeded staff member              |
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`                   | Generated by the initial seed, linked to its sales channel, read using Medusa Query and exported only for the storefront build |
| `CI_PUBLISHABLE_KEY_FILE`                              | Temporary file path set internally by the verification script                                                                  |
| `NODE_ENV`                                             | `production` inside the verification script                                                                                    |
| `MEDUSA_TELEMETRY_DISABLED`, `NEXT_TELEMETRY_DISABLED` | `1`                                                                                                                            |

For a local disposable database, adjust `DATABASE_URL` and the integration test
settings to your own disposable loopback instance with a database name beginning
with `medusa_ci_`. The harness supplies `MEDUSA_CI_HTTP=1` and the temporary
`E2E_DISPOSABLE`, `E2E_ADMIN_EMAIL` and `E2E_ADMIN_PASSWORD` browser fixtures. The script does not require Redis;
Medusa uses its default local providers.

## Build artifacts and caching

Turbo retains the existing docs `dist/**` and the storefront and partner app
`.next/**` outputs. The
backend build declares `.medusa/server/**` (compiled configuration, source,
package manifest and `public/admin/**`) and `.medusa/types/**` (generated types).
Backend and storefront build environment inputs are declared in `turbo.json`, so
changing their configuration invalidates the appropriate cache entry. A cached
backend build must restore the compiled server and admin, which the verification
script starts from `apps/backend/.medusa/server`. The verification gate forces
compilation inside its snapshot; ordinary builds continue to use caching.

CI build verification is not a staging deployment. Public Next.js variables and
generated static data are embedded during the build. These artifacts contain localhost
URLs and disposable seed data; [staging](/MTGO/quality/staging-deployment/) builds
its own images with its public values and its own key. Only the docs artifact is
published by this flow.
