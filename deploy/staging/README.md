# Staging deployment files

The staging stack for the DigitalOcean Droplet (issue #35). The runbook,
hosting plan, secrets and manual server steps are in the docs site page
[Staging deployment](../../apps/docs/src/content/docs/quality/staging-deployment.md).
The stack reuses the Droplet's existing Caddy and PostgreSQL container and
never changes the existing Compose stack.

| File                  | Purpose                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| `Dockerfile`          | Release images: targets `backend`, `partner` and `storefront`, built by `.github/workflows/on_main.yml`       |
| `compose.yaml`        | The staging stack; extracted from the backend image of each release by the deploy script                      |
| `.env.template`       | Values and secrets for `/srv/mtogo-staging/.env` on the Droplet                                               |
| `mtogo-deploy.sh`     | Installed as `/usr/local/sbin/mtogo-deploy.sh`: prepare, release, rollback, backup, restore, logs, monitoring |
| `mtogo-deploy-ssh.sh` | Installed as `/usr/local/sbin/mtogo-deploy-ssh`: forced SSH command that accepts only the four CI requests    |
| `sudoers.example`     | Lets the deploy user run only those four subcommands of the deploy script as root                             |
| `Caddyfile.example`   | Site blocks for the Caddy that already runs on the Droplet                                                    |

## Demo world

`sudo mtogo-deploy.sh demo-seed` seeds the demo world; the runbook is
[Seed the demo world](../../apps/docs/src/content/docs/quality/staging-deployment.md#seed-the-demo-world).

For Arrival estimates (#56), set both of these in `/srv/mtogo-staging/.env`
and restart the backend before the demonstration:

- `MTOGO_FF_ARRIVAL_ESTIMATE=true`: without it Customers see no estimate.
- `ORS_API_KEY`: without it a new Order shows "No arrival estimate available
  right now", whatever the Restaurant's history.

Then accept a new as soon as possible Order at each Restaurant:

| Restaurant           | `basis`              | Why                                           |
| -------------------- | -------------------- | --------------------------------------------- |
| Restaurant Scarpetta | `restaurant_history` | About ten seeded Orders a day                 |
| Dosa Darbar          | `platform_defaults`  | Just joined: the seed never gives it an Order |

Both deliver to 2200, 2100 and 2400, so one Customer can order from both. Keep
Dosa Darbar below five delivered Orders in 30 days: the fifth makes its
estimates history-based. A rerun of the seed keeps both outcomes.

## Monitoring

Optional request monitoring (Prometheus, Grafana and Node Exporter, with Loki
and Alloy behind `STAGING_LOGS_ENABLED=1`) lives in
`deploy/monitoring/compose.staging.yaml` and is run with
`sudo mtogo-deploy.sh monitoring up` (`monitoring update` installs a release's
monitoring files; deploys and rollback never change them, #180); the runbook is
[Staging request monitoring](../../apps/docs/src/content/docs/quality/staging-request-monitoring.md).
