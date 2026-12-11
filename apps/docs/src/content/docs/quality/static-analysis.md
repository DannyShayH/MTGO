---
title: Static analysis
description: What SonarQube Cloud analyzes in every app, which coverage it imports, and the conditions of the main-branch quality gate.
---

[![SonarQube Cloud quality gate](https://sonarcloud.io/api/project_badges/measure?project=DannyShayH_MTGO&metric=alert_status)](https://sonarcloud.io/project/overview?id=DannyShayH_MTGO)

[Open the SonarQube Cloud dashboard](https://sonarcloud.io/project/overview?id=DannyShayH_MTGO)
for code smells, duplication, security findings, hotspots and trends on `main`.
The badge shows the latest completed analysis, which can lag behind a delivery
while the workflow runs. Review security hotspots in Sonar; a hotspot needs human
review and does not necessarily represent a vulnerability.

## What SonarQube checks

SonarQube Cloud reads the source of every app and shared package (see
[coverage and scope](#coverage-and-scope)) and reports six kinds of findings:

| Check                 | What it finds                                                                                                        | Where it comes from                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Bugs**              | Code that is probably wrong at run time, such as a comparison that is always false. They set the reliability rating. | Rules in the quality profile                                                              |
| **Vulnerabilities**   | Code an attacker can exploit, including injection found by following user input to a dangerous call (taint analysis) | Rules and the JavaScript security engine                                                  |
| **Security hotspots** | Security-sensitive code that a person must review, for example a hard-coded credential or a weak random number       | Rules; a hotspot is closed only by a review in SonarQube Cloud                            |
| **Code smells**       | Maintainability problems such as high cognitive complexity. Their estimated fix time is the technical debt.          | Rules in the quality profile                                                              |
| **Duplication**       | Copied blocks of code across all analyzed files                                                                      | Copy-paste detection, no rules involved                                                   |
| **Coverage**          | Which lines the tests executed                                                                                       | Imported from our LCOV reports; Sonar does not run tests ([details](#coverage-and-scope)) |

The rules come from the organization's quality profiles, **Sonar way core**
for every language. The ones this repository uses are TypeScript (256 rules),
JavaScript (257), CSS (30), JSON (2), shell (11) and secrets detection (357),
counted on 10 December 2026. The local [SonarJS ESLint rules](#before-committing)
are a subset of the TypeScript and JavaScript rules.

## Quality gate conditions

The project uses Sonar's default gate, **Sonar way**. Every condition applies
to **new code** only, and the gate fails if any one of them fails:

| Condition                          | Passes when                                                                                | On `main`, 10 December 2026 |
| ---------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------- |
| Reliability rating on new code     | A: no bugs                                                                                 | A                           |
| Security rating on new code        | A: no vulnerabilities                                                                      | A                           |
| Maintainability rating on new code | A: technical debt at most 5% of the estimated time to write the code (30 minutes per line) | A                           |
| Coverage on new code               | At least 80% of the lines to cover                                                         | 94.0% (backend only)        |
| Duplicated lines on new code       | At most 3%                                                                                 | 0.9%                        |
| Security hotspots reviewed         | 100% of the hotspots in new code                                                           | 100% (none)                 |

**New code** is set to _previous version_. `sonar-project.properties` sets no
`sonar.projectVersion`, so the version has never changed and new code is every
line changed since the first analysis on 11 November 2026. In practice that is
almost the whole repository (163,089 new lines on 10 December 2026). The gate
therefore holds all of our code to these conditions, not only the latest
delivery.

The project is public, so anyone can check the conditions and current values
without signing in: open the dashboard's **Quality Gate** panel, or call
the [public quality gate status API](https://sonarcloud.io/api/qualitygates/project_status?projectKey=DannyShayH_MTGO).
Update the table above when the organization changes the gate.

## Every delivery

The `sonar` job in `.github/workflows/on_main.yml` runs on each push to `main`.
It can also be rerun with the Deploy workflow's manual trigger on `main`.
It checks out the full Git history, downloads `backend-coverage-<commit SHA>`
and `frontend-coverage-<commit SHA>` from the Ready run for the delivered
commit and submits the analysis with the official SonarQube scan action. Node
setup and dependency installation remain so analysis can resolve imported types
and extended TypeScript configurations. It does not start PostgreSQL or rerun
tests: the Ready flow produced both reports from the same commit (see
[coverage and scope](#coverage-and-scope)).
`sonar-project.properties` holds the public project keys and analysis scope.

The scanner waits for the quality gate and fails the job if the gate fails or
times out. Check the Deploy workflow logs and the dashboard when this happens.
After every `gh deliver`, confirm that the Sonar job passes and that the
dashboard analysis revision matches the delivered commit. If the gate fails,
open a fix issue straight away using the repository issue template and leave it
in Backlog for the developer to prioritize. Record the failed run and findings.

This is a **post-delivery check**: the change has already reached `main`.
It does not block the ready flow or roll back a delivery. Docs deployment runs
independently, so the quality page remains available when analysis fails.
The organization's plan cannot analyze `ready/*` branches, so the gate cannot
run before the merge; see [branch analysis and plans](#branch-analysis-and-plans).

## Before committing

`npm run lint` applies SonarSource's `eslint-plugin-sonarjs` recommended rules
and type-aware `@typescript-eslint/no-floating-promises` to backend TypeScript,
including Admin TSX. The backend config reuses `eslint.config.ts` at the root;
its parser uses the backend tsconfig. Medusa's preset keeps generated files,
tests and fixtures outside production lint. The storefront and partner app keep
their own Next.js lint configuration, with one SonarJS rule added:
[cognitive complexity](#cognitive-complexity). This local scope is narrower than
the Cloud scan.

`npm run lint` then runs `npm run lint:scripts`, which applies the same SonarJS
recommended rules to the root `scripts/*.mjs` files, their `*.test.mjs` tests
included, as the Cloud scan analyses them. `scripts/tsconfig.json` gives the
parser type information, which rules such as `reduce-initial-value` need. Before
#325, script findings only showed up on `main` after `gh deliver` (#321, #322).
Last, `npm run lint:packages` checks the cognitive complexity of `packages/*`.

The `lint` check runs in both `trunk-worthy` (pre-commit and issue-branch CI)
and `ready-checks`. `trunk-worthy` also runs
`shellcheck --enable=require-double-brackets scripts/*.sh`. ShellCheck is
installed by `post-create` and `prep-runner`; in an existing container run
`gh insitu run install-shellcheck` once. Its optional SC2292 rule catches Bash
`[ ]` tests and recommends `[[ ]]`.

### Cognitive complexity

A function may have a cognitive complexity of at most 15. `npm run lint`, and so
`trunk-worthy`, fails on `sonarjs/cognitive-complexity` above it. SonarQube Cloud
does not check this: its rule S3776 is not active in Sonar way core.

| Code                                                                  | Checked by                                                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Backend, Admin UI included, and root `scripts/`                       | SonarJS's recommended rules in `eslint.config.ts`                                                 |
| Storefront and partner app: every file, components and tests included | `eslint.complexity.mjs`, imported by each app's `eslint.config.mjs` (#337, #338)                  |
| `packages/*`                                                          | `eslint.complexity.mjs`, imported by `eslint.config.ts` and run by `npm run lint:packages` (#337) |

The backend and `packages/*` leave their tests out. When a function exceeds the
limit, extract named helpers; do not disable the rule. In a React component,
move the decisions into a pure `.ts` file with unit tests first, then split what
is left into smaller components. In a server action or route handler, move the
decisions into a pure helper under `src/lib/`, where a `node --test` spec can
load it. A helper that interprets the API's error responses stays in
`src/lib/data/` ([coding standard](/MTGO/way-of-working/coding-standard/), 7.2).

The limit is 15, not the cyclomatic complexity of 10 that the course names. It
is SonarSource's default and what the backend already used. Cyclomatic
complexity counts every branch alike, so a flat `switch` scores as badly as
nested conditions; cognitive complexity adds weight for nesting, which is what
makes a function hard to read. If the team prefers the course's number, the
plugin also has `sonarjs/cyclomatic-complexity`.

### Findings the local checks cover

Local checks cover these findings from issue #80:

| Cloud rule                        | Local coverage                                               | Fix                                                                      |
| --------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| S2871, missing sort comparator    | `sonarjs/no-alphabetical-sort`, with type information        | Postal-code lists use `localeCompare`                                    |
| S9383, unhandled promise          | `@typescript-eslint/no-floating-promises`, backend only      | Await navigation and propagate the async saved callback                  |
| S5145, log injection              | No equivalent taint analysis in this ESLint plugin           | Log only the count, without the external source timestamp                |
| S6505, on-demand npm installation | ShellCheck does not model npm package resolution             | Use `npm exec --no -- medusa ...` to require installed packages          |
| S4036, command found through PATH | `sonarjs/no-os-command-from-path` in `scripts/`              | Start `resolveExecutable(name)`, an absolute path (#321)                 |
| S6959, `reduce()` without initial | `sonarjs/reduce-initial-value` in `scripts/`                 | Give every `reduce()` an initial value (#322)                            |
| S7727, function passed to `map()` | None: `unicorn/no-array-callback-reference` is not installed | Pass the arguments explicitly, `map((id, index) => f(id, index))` (#318) |

ShellCheck catches shell syntax and common shell mistakes, but does not catch
S6505. Review every `npm exec` change for `--no` before its argument separator.
SonarJS also checks maintainability, reliability and some security patterns; it
does not reproduce the Cloud quality gate, security taint analysis, coverage or
duplication checks. See the [plugin's rule list and limitations](https://github.com/SonarSource/SonarJS/tree/master/packages/analysis/src/jsts/eslint-plugin).
No rules are suppressed: a finding is fixed, or after review marked as a
false positive on that one finding in SonarQube Cloud, with the reason
recorded [below](#findings-reviewed-as-false-positives). The additional backend lint findings were small enough
to fix in #80, including unused seed code and nested conditionals.

### Findings reviewed as false positives

The findings open on 4 December 2026 were fixed in #325, except these. Each one
is marked in SonarQube Cloud with the reason below after the delivery is
scanned. Re-check them when the code around them changes. A hotspot that waits
for review fails the gate's "security hotspots reviewed" condition, so review
new ones on the day they appear.

| Rule  | Where                                                                                               | Why the code stays                                                                                                                                                                         |
| ----- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S7767 | `seeded-random.ts`, `demo-world/plan.ts`, `statement-population-plan.ts`, `demo-statements-plan.ts` | `\| 0` wraps to a 32-bit integer in the mulberry32 generator and the string hashes. `Math.trunc` does not wrap, so every seeded plan would change.                                         |
| S6845 | Admin statement page (days and entries tables), Restaurant menu section                             | `tabIndex={0}` on a labelled `role="region"` lets keyboard users scroll a table wider than the screen (WCAG 2.1.1). Removing it makes the hidden columns unreachable without a mouse.      |
| S9379 | Storefront location search                                                                          | Focus moves only after the Customer chooses to change location, into the search field that action opens. It never moves on page load.                                                      |
| S2068 | `@dtc/i18n`: `customer-auth.ts`, `delivery-agent.ts`, `messages.ts` (vulnerabilities, #337)         | `password: "Adgangskode"` is the label of a password field in the Danish text, not a credential. The rule reports vulnerabilities, not hotspots, so each one is marked **False positive**. |
| S6853 | Storefront requested delivery choice, `requested-delivery/index.tsx` (#337)                         | The label has text: the option's name, in a `<span>` nested deeper than the rule looks. It also wraps its radio button, so the two are associated.                                         |

## SonarQube for IDE

SonarQube for IDE is **optional**. The devcontainer does not install it, because
its ESLint bridge and Java language server together use about 1.9 GB of memory.
On a 16 GB laptop that is enough to freeze WSL once tests or builds start; see
[memory on a 16 GB laptop](/MTGO/architecture/technology-stack/#memory-on-a-16-gb-laptop).
The checks that block delivery do not depend on it: `npm run lint` runs the
SonarJS rules [before committing](#before-committing), and SonarQube Cloud runs
on [every delivery](#every-delivery).

To install it, open the Extensions view inside the devcontainer, filter on
**Recommended** (`@recommended`) and install `SonarSource.sonarlint-vscode` in
the container. `.vscode/extensions.json` recommends it. Uninstall it, or disable
it for the workspace, when you need the memory back.

The devcontainer still installs Java 21 through its cross-architecture Java
feature, and `.vscode/settings.json` points the extension at the feature's
stable SDKMAN path, so the extension starts without a Java-runtime error once it
is installed. Rebuild and reopen the devcontainer after changing branches to
receive that runtime; reloading the VS Code window does not install a newly
declared devcontainer feature.

The `Devcontainer runtime acceptance` workflow performs clean x64 and ARM64
builds when the development-container configuration changes. On each
architecture it starts the SonarQube for IDE language server with the configured
Java runtime, opens this workspace's `devcontainer.test.ts` file and waits for
TypeScript diagnostics. It downloads the extension itself, so it does not depend
on the devcontainer installing it. It runs standalone and does not receive a
Sonar token. After installing the extension locally, reproduce the same runtime
check with:

```bash
node scripts/verify-sonarqube-ide.mjs
```

The workflow retries interrupted extension downloads, including connection
resets. Each retry replaces the partial VSIX file, and extraction must succeed
before the devcontainer build starts.

Use [connected mode](https://docs.sonarsource.com/sonarqube-for-vs-code/connect-your-ide/setup)
to synchronize the project's rules and issue statuses:

1. Open **SONARQUBE SETUP > CONNECTED MODE**, then **Add SonarQube Cloud Connection**.
2. Select the EU region (`sonarcloud.io`), authenticate with your own user token
   in the extension, and select organization `dannyshayh`.
3. Choose **Add Project Binding**, select this workspace and project
   `DannyShayH_MTGO`. Accept **Configure Binding** if detected automatically
   from `sonar-project.properties`.
4. Check that the connection is active and inspect findings while editing.
   Keep credentials in the extension's secure storage; never commit tokens.

Connected mode improves editor feedback but does not replace the Cloud scan.

## Coverage and scope

Since #336 the analysis covers every app and shared package. The ready flow
measures coverage in two jobs, and the Sonar job on `main` imports both reports
for the same commit:

```mermaid
flowchart LR
  subgraph ready["Ready flow, on the ready/* commit"]
    jest["Backend coverage<br/>Jest unit + HTTP tests<br/>3 shards, 80% threshold"]
    node["Frontend and package coverage<br/>node --test with coverage<br/>no threshold"]
    jest --> blcov[("backend-coverage-SHA<br/>apps/backend/coverage/lcov.info")]
    node --> flcov[("frontend-coverage-SHA<br/>coverage/lcov.info in storefront,<br/>partner, i18n, logging,<br/>next-react and ui")]
  end

  subgraph main["Sonar job, after the merge to main"]
    src["Source of every app,<br/>package and script"] --> scan["SonarQube scan"]
    blcov --> scan
    flcov --> scan
    scan --> gate{{"Quality gate<br/>Sonar way, new code"}}
  end
```

| Area                                                | Analyzed (rules, duplication) | Coverage comes from                    | Left out of coverage, and why                                                                                                        |
| --------------------------------------------------- | ----------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/backend/src`                                  | Yes                           | Jest unit and HTTP integration tests   | Admin UI, migrations, `scripts/` and `migration-scripts/`, as in Jest's `collectCoverageFrom` ([threshold](/MTGO/quality/coverage/)) |
| `apps/storefront/src`                               | Yes                           | `node --test` unit specs               | React components and pages (`.tsx`): the [browser journeys](/MTGO/quality/browser-verification/) prove them, and they write no LCOV  |
| `apps/partner/src`                                  | Yes, since #336               | `node --test` unit and component specs | React components and pages (`.tsx`), for the same reason                                                                             |
| `packages/i18n`, `logging`, `next-react`, `ui`      | Yes, since #336               | `node --test` unit specs               | Nothing                                                                                                                              |
| `packages/charts/src`                               | Yes, since #336               | None: the package has no tests yet     | Its chart components (`.tsx`). Its two `.ts` files count as uncovered                                                                |
| `apps/docs/src`, `apps/docs/scripts`, `scripts`     | Yes                           | None                                   | All of it. The docs Vitest suite and the script tests are not imported                                                               |
| Tests: `__tests__/`, `*.spec.*`, `*.test.*`, `e2e/` | As test code                  | Not applicable                         | Not applicable                                                                                                                       |

Tests are classified separately, and generated docs, build output and image
assets are excluded. Source in scope that no test loads still counts: SonarQube
gives a file that is missing from every LCOV report zero coverage, so untested
server actions in `lib/data/` lower the figure. The partner component specs
bundle a component with esbuild before rendering it, so Node attributes those
runs to no `.tsx` file. That is one more reason the `.tsx` files stay out of
coverage, as the backend's Admin UI does.

Both reports must be relative to the repository root, where the scanner runs,
so a path cannot be confused with another app's. The Sonar job rewrites Jest's
`src/` paths to `apps/backend/src/`, and `scripts/frontend-coverage.sh` adds the
workspace to Node's paths (`src/lib/x.ts` becomes `apps/partner/src/lib/x.ts`).

Ready uploads `backend-coverage-<commit SHA>` only after the merged coverage of
its three shards passes the thresholds, and `frontend-coverage-<commit SHA>`
after every storefront, partner and package test passes.
The artifacts are retained for three days, like the docs site artifact. The merge
fast-forwards `main`, so the delivered SHA matches the reports' Ready SHA. Sonar
selects unexpired artifacts with both the exact name and matching source SHA;
it never falls back to another commit. Missing, expired or empty coverage fails
the job visibly before scanning. To recover, rerun Ready for the same commit to
produce the artifacts, then rerun Deploy on that commit.

Unit tests alone cannot meet the four 80% thresholds, because workflows and routes
are exercised through HTTP. Run `npm run test:coverage` from `apps/backend` with a
disposable PostgreSQL to reproduce coverage locally. For the frontend and
packages, run `bash scripts/frontend-coverage.sh` from the root; it needs no
database.

### What the wider scope did to the gate

Measured locally before #336 was delivered, on 10 December 2026: the 823
storefront, partner and package tests pass, and the files they load have 99%
line coverage. Counting the files no test loads, the estimate for coverage on
new code is 82–87%, down from 94% for the backend alone. With the `.tsx` files
included it would be 62–72%, below the gate's 80%. Duplication stays far below
3%. Running the profile's active SonarJS rules locally found nothing in the
partner app and three S2068 findings in `@dtc/i18n`, which are reviewed as
[false positives](#findings-reviewed-as-false-positives).

The first Cloud scan of the wider scope (commit `67909636`) failed the gate on
those three, which count as vulnerabilities, and on one bug in the partner app:
S9383, a promise chain in `location-sharing.tsx` whose last step could fail
unhandled. #337 ends it with a `.catch` that shows the location as unavailable.

## Service setup

The public project is `DannyShayH_MTGO` in organization `dannyshayh`.
Its main branch must be `main`. CI requires:

1. In the project's **Administration > Analysis Method**, turn **Automatic
   Analysis off**. CI-based analysis is required to import coverage.
2. Generate a token with permission to execute analysis for this project and
   save it directly as the GitHub Actions repository secret `SONAR_TOKEN`.
   Never put it in `sonar-project.properties`, documentation or workflow arguments.
3. After delivery, check the Deploy workflow's Sonar job and confirm the dashboard
   analysis revision matches the delivered commit. Once backend tests exist,
   confirm that the scan imports LCOV and the dashboard displays coverage.

## Branch analysis and plans

Sonar's [subscription documentation](https://docs.sonarsource.com/sonarqube-cloud/administering-sonarcloud/managing-subscription/subscription-plans)
distinguishes Free from OSS: Free covers main-branch analysis; OSS includes
unlimited branch and pull request analysis for public projects. Public visibility
alone does not establish the organization's plan.

Checked on 12 November 2026:

- The repository admin confirmed in **Administration > Billing & Upgrade** that
  organization `dannyshayh` is on the Free plan, which analyzes only the `main`
  branch.
- The public `api/navigation/organization?organization=dannyshayh` endpoint
  reports `subscription: FREE`.
- `api/project_branches/list?project=DannyShayH_MTGO` lists only `main`, and
  `api/project_pull_requests/list` lists no pull requests.

### Decision: the quality gate stays post-delivery

[Issue #98](https://github.com/DannyShayH/MTGO/issues/98) asked for the ready flow to block the merge to `main` on the Cloud
quality gate. The Free plan cannot analyze the `ready/*` commit, so the ready
flow cannot wait for a gate result on that commit before `merge-to-trunk`.
The `sonar` job in `on_main.yml` therefore stays the only Cloud scan, and it
runs after delivery.

We do not scan an unmerged `ready/*` commit as the `main` branch to get around
the plan limit. The `main` dashboard, badge and new-code period would then
include commits that never reached `main`, and a rejected delivery would
distort the trend.

Before the merge, the ready flow still blocks on the local checks: ESLint with
`eslint-plugin-sonarjs`, ShellCheck (through `trunk-worthy` in the backend job)
and the backend's 80% Jest coverage
threshold. Duplication, security taint analysis and the gate's conditions on
new code are checked only after delivery. A failed gate is handled with a fix
issue, as described under [every delivery](#every-delivery).

Revisit this decision if the organization moves to a plan with branch analysis,
such as the OSS plan for public projects. The ready flow would then scan the
`ready/*` commit with the LCOV report from its backend job and make
`merge-to-trunk` wait for the gate. In #98 the team chose to keep the
post-delivery scan on `main` in that case, so the `main` dashboard and trends keep updating.

The default Sonar quality gate complements our local checks; it does not replace
the ready flow's Jest coverage threshold.

CodeQL is a possible additional security check. It is not enabled by this
integration; dependency checks are described under
[dependency security](/MTGO/quality/dependency-security/).

See Sonar's [JavaScript and TypeScript coverage guide](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/test-coverage/javascript-typescript-test-coverage)
for the CI analysis and LCOV requirements.
