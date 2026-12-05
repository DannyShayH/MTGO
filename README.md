# MTOGO

[![Deploy](https://github.com/DannyShayH/MTGO/actions/workflows/on_main.yml/badge.svg)](https://github.com/DannyShayH/MTGO/actions/workflows/on_main.yml)
[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=DannyShayH_MTGO&metric=alert_status)](https://sonarcloud.io/project/overview?id=DannyShayH_MTGO)
[![Docs](https://img.shields.io/badge/docs-GitHub%20Pages-blue)](https://dannyshayh.github.io/MTGO/)

MTOGO is a food delivery platform. Customers order from local Restaurants,
MTOGO's own employed Delivery agents bring the food, and MTOGO earns a
commission on every Order. It is a semester project at Erhvervsakademi
København, built with Kanban, DevOps and Continuous Delivery. The data is
synthetic and payments are mocked.

**[Documentation](https://dannyshayh.github.io/MTGO/)** ·
**[Board](https://github.com/users/DannyShayH/projects/2)** ·
**[Releases](https://dannyshayh.github.io/MTGO/releases/)** ·
**[Architecture decisions](https://dannyshayh.github.io/MTGO/architecture/decisions/)**

## What it does

| Who                  | Where        | What they can do                                                                                                                                    |
| -------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Customers**        | Storefront   | Create an account with delivery details, browse Restaurants by cuisine, order from one Restaurant and pay, follow the Order live, rate the delivery |
| **Restaurant staff** | Partner app  | Keep their own menu and opening hours, accept and prepare Orders, read their monthly statement of fees                                              |
| **Delivery agents**  | Partner app  | Claim a delivery, pick it up, hand it over, and follow their monthly bonus                                                                          |
| **MTOGO operators**  | Medusa Admin | Onboard Restaurants, watch operations live, cancel and refund Orders, follow earnings and agent bonuses                                             |

Every app is in Danish and English. What each release added is in the
[release notes](https://dannyshayh.github.io/MTGO/releases/), and the agreed
business rules are in the
[domain model](https://dannyshayh.github.io/MTGO/product/domain-model/).

## How it is built

| Part           | Technology                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------- |
| Backend, Admin | [Medusa](https://docs.medusajs.com) v2 as a modular monolith, PostgreSQL, Redis              |
| Storefront     | Next.js on the Medusa starter storefront, Medusa UI                                          |
| Partner app    | Next.js, Medusa UI with the MTOGO design tokens                                              |
| Documentation  | Astro Starlight, Mermaid and Apache ECharts, published on GitHub Pages                       |
| Quality        | Jest, Vitest, Playwright, ESLint, dependency-cruiser, SonarQube Cloud                        |
| Delivery       | GitHub Actions, [TakT](https://github.com/mindovermachine-dev/how-we-work) trunk-based flow  |
| Hosting        | Docker Compose on a DigitalOcean Droplet behind Caddy; Prometheus and Grafana for monitoring |

Everything is TypeScript in one npm workspace with Turborepo. The
[technology stack](https://dannyshayh.github.io/MTGO/architecture/technology-stack/)
explains each choice, and the
[architecture overview](https://dannyshayh.github.io/MTGO/architecture/) shows how the
applications connect.

```text
apps/
├── backend/      Medusa application: API routes, workflows, modules, Admin extensions
├── storefront/   Next.js storefront for Customers
├── partner/      Next.js app for Restaurant staff and Delivery agents
└── docs/         Documentation site and flow metrics
packages/         Shared design tokens, Danish and English text, charts and logging
deploy/           Staging release and the monitoring stack
```

## How we work

Every change starts as an issue on the
[board](https://github.com/users/DannyShayH/projects/2), is built on its own
branch, passes the automated quality gate and lands on `main` as one commit.
Each delivery to `main` is deployed to staging. The
[way of working](https://dannyshayh.github.io/MTGO/way-of-working/) describes
the Kanban policies and the Definition of Done, and the
[flow metrics](https://dannyshayh.github.io/MTGO/flow-metrics/) track
throughput and cycle time.

## Development

The [local setup guide](https://dannyshayh.github.io/MTGO/quality/local-setup/)
takes you from a fresh clone to the running apps in the devcontainer, and
lists the commands every change goes through. AI agents follow
[`AGENTS.md`](./AGENTS.md); `CLAUDE.md` and
`.github/copilot-instructions.md` point to it.

## Credits

- The assignment comes from Erhvervsakademi København.
- The backend, Admin and storefront are built on [Medusa](https://medusajs.com)
  and its starter.
- The delivery flow uses [TakT](https://github.com/mindovermachine-dev/how-we-work)
  by Lars Kruse.
- The people behind the work are on the
  [contributors](https://github.com/DannyShayH/MTGO/graphs/contributors) page.

## Licence

MIT, see [`LICENSE`](./LICENSE). The licence file comes from the Medusa
starter this project was built on.
