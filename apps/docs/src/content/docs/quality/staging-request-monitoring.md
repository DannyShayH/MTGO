---
title: Staging request monitoring
description: Private Prometheus, Grafana and Node Exporter beside the staging application on the Droplet, with a login-protected Viewer dashboard, memory readings, and monitoring that survives application releases and rollback.
---

**What this page is for:** the private Prometheus and Grafana beside the
staging application on the Droplet. It shows real staging traffic on a
login-protected dashboard, with memory, host and alert-mail readings. Most of
the page is the repository admin's setup and operation runbook.

| To …                          | Go to                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------- |
| See what can reach what       | [Access model](#access-model)                                                                               |
| Set it up on the Droplet      | [Activation (repository admin)](#activation-repository-admin)                                               |
| Operate, release or roll back | [Operation](#operation), [Releases and rollback](#releases-and-rollback), [Rollback](#rollback)             |
| Read host load and capacity   | [Host CPU, memory and disk](#host-cpu-memory-and-disk), [Capacity across deploys](#capacity-across-deploys) |
| Know which alerts are mailed  | [Alert mails](#alert-mails)                                                                                 |
| Fix a problem                 | [Troubleshooting](#troubleshooting)                                                                         |

**Background.**

This is issue [#194](https://github.com/DannyShayH/MTGO/issues/194), part of
[#167](https://github.com/DannyShayH/MTGO/issues/167). It runs the request
metrics from [local monitoring](/MTGO/quality/local-request-monitoring/)
(#169 and #170) on the staging Droplet, so the team can look at real staging
traffic before deciding on the log pipeline. It adds Prometheus and Grafana,
and from #182 Node Exporter.
Loki and Alloy for approved application events are an opt-in on top of this
(`STAGING_LOGS_ENABLED=1`, see
[approved application events](/MTGO/quality/approved-application-events/#staging-opt-in)). The full four-component capacity gate and
acceptance remain [#183](https://github.com/DannyShayH/MTGO/issues/183) and
[#184](https://github.com/DannyShayH/MTGO/issues/184). Which panel shows which
non-functional requirement, and how the team accepts a deploy against the
**Requirements** row, is in
[non-functional requirements and their metrics](/MTGO/quality/monitoring-requirements/).

**Status:** prepared in the repository. The repository admin performs every
Droplet step below. Agents change repository files only and never connect to
the Droplet. Setup is one `.env` edit, one command, one Caddy block and one
command per Viewer.

## Access model

| Component               | Where it listens                                                                                | Reachable from                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Backend exporter        | `backend-metrics:9464` on `mtogo-staging-metrics`                                               | Prometheus only. No published port, no Caddy route. The API's `/metrics` 404s                                                        |
| Prometheus 3.16         | `prometheus:9090` on `mtogo-staging-metrics` and the stack's `logs` and `host-metrics` networks | Grafana uses it. The backend, storefront, Loki, Alloy and Node Exporter share one of its networks. No published port, no Caddy route |
| Loki and Alloy (opt-in) | `loki:3100` and `alloy:12345` on `logs`                                                         | Grafana and Prometheus. No published port, no Caddy route                                                                            |
| Node Exporter 1.13      | `node-exporter:9100` on the stack's `host-metrics` network                                      | Prometheus only. No published port, no Caddy route                                                                                   |
| Grafana 13.3            | `STAGING_BIND_ADDRESS:STAGING_GRAFANA_PORT` (port `3300`)                                       | Caddy over HTTPS at the Grafana hostname, with a login                                                                               |

`mtogo-staging-metrics`, `logs` and `host-metrics` are internal Docker networks:
no published ports and no internet. No application container is on `logs` or
`host-metrics`, so none has a path to Loki, Alloy or Node Exporter. Prometheus
is on all three, Grafana on the first two. Grafana has a login for every person. Anonymous access, sign-up,
organisation creation, public dashboards and external snapshots are off.
Grafana's brute-force login protection is on, and the session cookie is
`Secure` and `SameSite=Strict`. Everyone on the team gets an individual
**Viewer** account, who sees the provisioned dashboard and cannot change it or
its data source.

The admin creates and removes Viewers with the deploy script on the Droplet,
which calls Grafana on its bind address. Caddy answers 404 for Grafana's
server administration pages and APIs (`/admin`, `/api/admin`). This narrows
the public surface but does not fence off the `staging-admin` account: it can
still sign in on the public hostname and use organisation-level user,
data-source and dashboard APIs. Its long generated password and the
brute-force lockout are its real protection. Never share it or use it for
viewing.

:::note[Change from the issue text]
Issue #194 proposed an SSH tunnel for every Viewer and no Caddy route. On
20 November 2026 the developer chose a public, login-protected Grafana instead:
staging holds synthetic data only, the dashboard shows request counts only,
and team members should not need Droplet SSH access to look at it. Prometheus
and the exporter remain unreachable from the internet, as the issue requires.
[#181](https://github.com/DannyShayH/MTGO/issues/181) gives every team member
a Viewer account on this basis and records each member's acceptance
[below](#viewer-accounts-and-acceptance-181). The #167 specification is noted
the same way in
[Prometheus and Loki discovery](/MTGO/quality/prometheus-monitoring-discovery/#access-decision-20-november-2026).
:::

## Files

| Repository file                                    | Role                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploy/monitoring/compose.staging.yaml`           | Project `mtogo-staging-monitoring`: Prometheus, Grafana and Node Exporter with memory caps and fixed-name volumes                                                                                                                                                          |
| `deploy/monitoring/prometheus.yaml`                | Scrape targets `backend-metrics:9464`, `storefront-metrics:9465` and, for the [log pipeline](/MTGO/quality/approved-application-events/#pipeline-health-and-failures), `alloy:12345` and `loki:3100`, and the host `node-exporter:9100`; the same file the local demo uses |
| `deploy/monitoring/grafana/`                       | Provisioned data source and the read-only dashboard `mtogo-backend-requests`, shared with the local demo                                                                                                                                                                   |
| `deploy/monitoring/grafana/provisioning/alerting/` | The [alert mails](#alert-mails): four rules, the team's e-mail contact point and the notification policy                                                                                                                                                                   |
| `deploy/staging/compose.yaml`                      | Creates `mtogo-staging-metrics`, attaches the backend and storefront; `STAGING_METRICS_ENABLED=1` turns both exporters on                                                                                                                                                  |
| `deploy/staging/.env.template`                     | `STAGING_METRICS_ENABLED`, `STAGING_GRAFANA_URL`, `STAGING_GRAFANA_PORT`, `GRAFANA_ADMIN_PASSWORD`                                                                                                                                                                         |
| `deploy/staging/mtogo-deploy.sh`                   | `monitoring up`, `update`, `down`, `status`, `viewer-add`, `viewer-remove` and `viewers`, for administrators only                                                                                                                                                          |
| `deploy/staging/Caddyfile.example`                 | The Grafana site block                                                                                                                                                                                                                                                     |

The monitoring stack is a separate Compose project. Deploys (`prepare`,
`release`, `rollback`) never start, stop or recreate it, and the CI identity
cannot run `monitoring`. `monitoring update` copies `deploy/monitoring/` out
of a release's backend image into `/srv/mtogo-monitoring/config`, so the
configuration always comes from a reviewed release and the Droplet needs no Git
checkout. Once installed, it stays until the next `monitoring update`: an
application deploy or rollback never changes it (see
[releases and rollback](#releases-and-rollback)). The backend's exporter counts the same responses as locally:
browser calls through Caddy, server-side calls from the storefront and the
partner app, and early refusals. A split staging worker serves no HTTP and is
not scraped.

## Memory budget

The idle snapshot on 20 November 2026: 1,963 MB RAM, 883 MB available,
194 MB of 2,047 MB swap in use; the four MTOGO containers use about 494 MiB.

| Container     | Hard cap | Go memory limit | Persistent state                                  |
| ------------- | -------- | --------------- | ------------------------------------------------- |
| prometheus    | 192 MB   | 160 MiB         | Volume `prometheus-data`: 7 days, at most 512 MB  |
| grafana       | 448 MB   | 220 MiB         | Volume `grafana-data`: users, sessions            |
| node-exporter | 48 MB    | 32 MiB          | None; the volume `node-exporter-disk` stays empty |

With `STAGING_LOGS_ENABLED=1`, Loki (cap 256 MB, Go limit 200 MiB) and Alloy
(cap 160 MB, Go limit 120 MiB) run too.

The caps add at most 688 MB, or 1,104 MB with logs. Grafana's first cap of 256 MB (Go limit 220 MiB)
was too small for Grafana 13: on 20 November 2026 it sat at 99% of the cap
with 28% CPU, spending its time on garbage collection, and pages took 3 to
90 seconds or failed with 500. It was not killed. With the cap raised to
384 MB (Go limit unchanged) it settled at 326 MiB and 1.5% CPU, and health
answered in 0.11 s: about 100 MiB of Grafana's use is outside the Go heap. The
cap is now 448 MB with the Go limit kept at 220 MiB, leaving roughly 120 MiB
of headroom over that reading. Each cap also limits swap (`memswap_limit` equals
the memory limit), so a container cannot grow into the host's swap. The Go
memory limits make every container collect garbage before the kernel enforces
the cap. The tightest moment is a deploy: the migration container and the new
backend run next to the old one.

**Agreed floor:** `available` in
`free -m` stays at **200 MB or more** at every reading, including during a
deploy. If a reading falls below the floor, or `dmesg` shows an out-of-memory
kill, roll back the monitoring stack
([what to do](#when-memory-falls-below-the-floor)) and reopen the hosting question
with the team in #183.

## Activation (repository admin)

Commands run on the Droplet as an administrator account with sudo. Never paste
passwords into an issue, a commit or diagnostic output.

### 1. Before you start

- Deliver #194 and wait until the Deploy workflow has put it live
  (`sudo mtogo-deploy.sh status`).
- Re-install `mtogo-deploy.sh` from that commit, as in
  [staging deployment, step 4](/MTGO/quality/staging-deployment/#4-scripts).
  The `monitoring` command is new.
- Add a DNS `A` record for the Grafana hostname, pointing at the Droplet.
- Take the memory reading before activation, for the
  [acceptance record](#manual-acceptance-record):

```bash
free -m
sudo docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}'
```

### 2. Values

Add these lines to `/srv/mtogo-staging/.env` (see `deploy/staging/.env.template`).
`STAGING_BIND_ADDRESS` is reused for Grafana's port. Store the admin password
in the team's password manager. Grafana reads it only on its first start.

```bash
openssl rand -hex 24          # the GRAFANA_ADMIN_PASSWORD value
sudoedit /srv/mtogo-staging/.env
```

```text
STAGING_METRICS_ENABLED=1
STAGING_GRAFANA_URL=https://grafana.staging.example.org
STAGING_GRAFANA_PORT=3300
GRAFANA_ADMIN_PASSWORD=<the generated value>
GRAFANA_ALERT_RECIPIENTS=<team addresses, comma-separated>
GRAFANA_RESEND_API_KEY=<the Grafana key from Resend, see alert mails>
```

### 3. Start

```bash
sudo mtogo-deploy.sh monitoring up
```

It refuses to run unless `STAGING_METRICS_ENABLED=1`, both Grafana values
and `GRAFANA_ALERT_RECIPIENTS` are set. Then it:

1. Recreates the backend with the exporter on, if its setting changed. The
   API restarts for about a minute; the storefront and partner app keep running.
2. The first time only: copies `deploy/monitoring/` from the live release to
   `/srv/mtogo-monitoring/config.new` and checks it.
3. Checks the Compose file and `promtool check config` (and Loki's
   configuration with `STAGING_LOGS_ENABLED=1`). On the first install, only a
   passing folder replaces `/srv/mtogo-monitoring/config`.
4. Starts (or recreates) Prometheus, Grafana and Node Exporter, removes every
   permission of the `MTOGO alerts` folder so only `staging-admin` sees the
   alert rules (#248), and prints their status.

Later, `monitoring up` restarts with the installed configuration. When a
release changes `deploy/monitoring/`, install its files on purpose:

```bash
sudo mtogo-deploy.sh monitoring update            # from the live release
sudo mtogo-deploy.sh monitoring update <sha>      # from another kept release
```

Deploys, rollback, `monitoring up` and `monitoring down` keep history,
accounts and collector positions: the volumes belong to the monitoring project.
`monitoring down` never passes `--volumes`; a manual
`docker compose down --volumes` on `mtogo-staging-monitoring` deletes them.

### 4. Caddy

Add the Grafana block from `deploy/staging/Caddyfile.example` to the existing
Caddy configuration with the real hostname, then reload Caddy the way the
existing stack does. The upstream is `STAGING_BIND_ADDRESS:STAGING_GRAFANA_PORT`:
with Caddy in a container, that is the `docker0` gateway, as for the
application blocks. Keep the `@server_admin` matcher. Do not add a route for
Prometheus or the exporter. The firewall stays at 22, 80 and 443.

```text
grafana.staging.example.org {
	encode gzip
	@server_admin path /admin /admin/* /api/admin/*
	respond @server_admin 404
	reverse_proxy 172.17.0.1:3300
}
```

### 5. Admin sign-in and Viewer accounts

The admin account is `staging-admin`, with the `GRAFANA_ADMIN_PASSWORD` from
`/srv/mtogo-staging/.env`. Sign in at `https://<grafana hostname>/login`. Use it
only for checks the Viewer cannot do; Caddy answers 404 for the server
administration pages, so manage people with the commands below, not in the UI.

One command per team member. It prints a generated first password once; hand
it over through the password manager, not chat or an issue. Each person then
changes it under **Profile → Change password**.

```bash
sudo mtogo-deploy.sh monitoring viewer-add <login>
sudo mtogo-deploy.sh monitoring viewer-remove <login>   # when someone leaves
sudo mtogo-deploy.sh monitoring viewers                 # who has an account
```

`monitoring viewers` (#181) lists every Grafana account with its role and
when it last signed in, so you can see whom to remove:

```text
LOGIN                    ROLE      LAST SIGN-IN
staging-admin            Admin     2026-11-25 09:14 UTC
anna                     Viewer    2026-11-26 06:45 UTC
bo.k                     Viewer    never
```

It prints no password or e-mail address. **Last sign-in** is Grafana's
_last seen_ time, which Grafana moves on while a person uses it; `never`
means the account has not signed in since it was created, as Grafana's own
user list shows it. Use one login per person, never a shared one, and never
the CI identity or `staging-admin` for viewing.

### 6. Check privacy and the Viewer

From your own machine (outside the Droplet):

```bash
curl -s -o /dev/null -w '%{http_code} api /metrics\n'    https://api.staging.example.org/metrics
curl -s -o /dev/null -w '%{http_code} grafana health\n'  https://grafana.staging.example.org/api/health
curl -s -o /dev/null -w '%{http_code} admin API\n'       https://grafana.staging.example.org/api/admin/users
curl -s -o /dev/null -w '%{http_code} anonymous query\n' https://grafana.staging.example.org/api/datasources/uid/mtogo-prometheus
nc -vz -w 5 <droplet-ip> 3300; nc -vz -w 5 <droplet-ip> 9090; nc -vz -w 5 <droplet-ip> 9464
```

Expected: `404`, `200`, `404`, `401`, and all three `nc` attempts fail. On the
Droplet, only Grafana's port is bound on the host, and only on the bind
address:

```bash
sudo ss -tlnp | grep -E ':(3300|9090|9464)\b'
```

Then sign in at the Grafana hostname as a Viewer and open the dashboard
**MTOGO → MTOGO — backend API requests and process**. Generate an early rejection and an
unknown URL from your machine:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://api.staging.example.org/admin/orders/order_synthetic
curl -s -o /dev/null -w '%{http_code}\n' https://api.staging.example.org/store/products
curl -s -o /dev/null -w '%{http_code}\n' https://api.staging.example.org/no-such-route
```

Expected after the next scrape and refresh (up to 45 seconds): **UP — scrape
succeeded**, `GET early_rejection — HTTP 401`, `GET early_rejection — HTTP 400`
and `GET unmatched — HTTP 404`, next to the real staging traffic by route
pattern. The **Request coverage** panel, in the collapsed **How to read this
dashboard** row, describes the staging `backend` container. As a Viewer, the dashboard offers no save, and the data source and
the Administration pages are not available.

Staging reuses the same provisioned dashboard. Deploys do not update it:
after a release that changes the dashboard or Prometheus configuration, run
`sudo mtogo-deploy.sh monitoring update` to install that release's files
(`monitoring status` names the release they came from). From #171 it shows
the data state, response rate, 5xx proportion and p95 panels described in
[local request monitoring](/MTGO/quality/local-request-monitoring/).
Deliberate failure tests stay on the local stack, never on staging.

From a release with #172, the **HTTP-serving process** row shows the CPU (in cores), resident
and heap memory (bytes) and event-loop delay (seconds) of the staging
`backend` container's Node process. The CPU value is not the Droplet's
utilization: the host also runs the storefront, partner app, Redis and the
non-MTOGO containers, which only the [Host row](#host-cpu-memory-and-disk) covers, all together. Compare resident memory with the
backend's `docker stats` reading. They are close but not equal: one is the
process's resident set, the other the memory the container's cgroup is
charged for. The meaning and useful range of each
value are in
[local request monitoring](/MTGO/quality/local-request-monitoring/#http-serving-process-cpu-memory-and-event-loop-delay-172).
The process collectors add a few dozen bounded series to Prometheus.

From a release with #173, the collapsed **Streams and interrupted requests** row shows open kitchen feeds
(partner app Server-Sent Events), their terminations by outcome and
interrupted requests. Feeds and interruptions never enter the ordinary counts,
rate or p95. Expect one active feed per signed-in kitchen screen. Feeds ended by a deploy
are not recorded: collection stops with the old process, and the restart
resets the counters. Meanings are in
[local request monitoring](/MTGO/quality/local-request-monitoring/#streams-and-interrupted-requests-173).
Leave the interruption demonstration (stopping the database) to the local
stack.

### 7. Memory readings after activation and during a deploy

Take the reading from step 1 again after activation. For the deploy reading,
run this in a second SSH session while a delivery (or
`sudo mtogo-deploy.sh deploy <current sha> --skip-migrations`) runs, and stop
it with Ctrl+C when the deploy finishes:

```bash
while sleep 5; do
  printf '%s available=%s MB\n' "$(date -u +%T)" "$(free -m | awk '/^Mem:/ {print $7}')"
  sudo docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' | grep -E 'mtogo|prometheus|grafana'
done | tee ~/mtogo-deploy-memory.log
```

Record the lowest `available` value and the container readings next to it.
Compare them with the floor above.

## Operation

```bash
sudo mtogo-deploy.sh monitoring status   # source release and container health
sudo docker logs --since=10m mtogo-staging-monitoring-grafana-1
sudo docker logs --since=10m mtogo-staging-monitoring-prometheus-1
sudo mtogo-deploy.sh monitoring up       # restart after a problem; history survives
sudo mtogo-deploy.sh monitoring update   # install the live release's monitoring files
```

A backend restart or deploy resets the raw counts. Rolling five-minute values
need two scrapes after the restart, and the dashboard shows the gap. Stopping
Prometheus or Grafana never affects the application.

## Releases and rollback

Issue [#180](https://github.com/DannyShayH/MTGO/issues/180). Monitoring is
managed apart from the application, so deploys and rollback keep it running and
keep its history.

| Part                 | Owner and lifecycle                                                                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Containers           | Compose project `mtogo-staging-monitoring`. `prepare`, `release`, `deploy` and `rollback` run the project `mtogo-staging`; their `--remove-orphans` removes only that project's containers                                             |
| Configuration        | `/srv/mtogo-monitoring/config`, outside `releases/`. Release pruning and rollback never touch it. Only `monitoring update` replaces it, and only with a folder that passed its checks                                                  |
| History and accounts | Volumes `mtogo-staging-monitoring_prometheus-data`, `_grafana-data`, `_loki-data` and `_alloy-data`, in the monitoring project. Deploys, rollback, `monitoring up` and `monitoring down` keep them; only `down --volumes` deletes them |
| Scrape network       | `mtogo-staging-metrics`, created by the application release and joined by monitoring as `external`. Every release since #194 defines it the same way, so Compose reuses it and monitoring stays attached                               |
| Exporters            | Part of each release. Whether a release has them decides whether its targets are UP                                                                                                                                                    |

**Rollback to an uninstrumented release.** A release from before #194 (or
before #202 for the storefront) has no exporter and is not on the scrape
network. After `sudo mtogo-deploy.sh rollback` to it:

- the **Exporter scrape availability** panel shows **DOWN — scrape failed**,
  and the request panels show **Unavailable**, never zero traffic or zero
  failures;
- the history from before the rollback stays visible for its seven days;
- the monitoring configuration is unchanged. `monitoring update` without a SHA
  refuses such a release and keeps the installed files.

The targets return to UP after the next deploy of an instrumented release.
`monitoring up` and `monitoring update` also recreate the backend of the live
release, which is harmless for an uninstrumented one.

**Never change the scrape network's definition** in `deploy/staging/compose.yaml`.
Compose recreates a network whose definition changed, and Docker refuses while
monitoring containers are attached, so that deploy would fail.
`monitoring-lifecycle.unit.spec.ts` fails on such a change. For the same
reason, do not run `sudo mtogo-deploy.sh compose down`: it cannot remove the
network while monitoring is attached, and it stops the application.

Not covered: losing the Droplet or its disk loses the history. There is no
backup or replication of the monitoring volumes.

## Host CPU, memory and disk

Issue [#182](https://github.com/DannyShayH/MTGO/issues/182). From a release
with it, after `sudo mtogo-deploy.sh monitoring update`, the **Host** row of the
request dashboard shows the Droplet that monitoring shares with the
applications, read by Node Exporter every 15 seconds. All values are the whole
host's: MTOGO, monitoring and the non-MTOGO containers.

| Panel                                                 | Meaning                                                                                                                                                                                                                                     | Colour                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Host CPU used                                         | Share of all cores' time over five minutes, without idle and waiting for the disk; includes time the hypervisor took (steal). High for minutes outside a deploy means the Droplet is too busy                                               | Neutral: no limit is agreed          |
| Host load per core                                    | Five-minute load average divided by the cores: tasks that run, or wait for a core or the disk. Staying above 1 means work queues; with a low CPU value it queues at the disk. The chart shows the 1, 5 and 15 minute load next to the cores | Neutral: no limit is agreed          |
| Host memory available                                 | Memory the kernel can hand out without swapping; `available` in `free -m`                                                                                                                                                                   | Green from 200 MB, red below (floor) |
| Host memory available — lowest in the displayed range | The lowest `available` of every scrape in the displayed range (#183); a capacity reading as one number                                                                                                                                      | Green from 200 MB, red below (floor) |
| Host swap used                                        | Swap total minus swap free. Growing while memory is low means the Droplet is too small                                                                                                                                                      | Neutral: no limit is agreed          |
| Host swap used — most in the displayed range          | The most swap in use at any scrape in the displayed range (#183)                                                                                                                                                                            | Neutral: no limit is agreed          |
| Host disk free — root file system                     | Space an ordinary process can still use, as a share of the disk's size (`Avail` in `df`)                                                                                                                                                    | Amber below 20 %, red below 10 %     |
| Host disk free — Docker volumes                       | The same for the disk with the Docker volumes. On the Droplet it is the root file system, so both are equal                                                                                                                                 | Amber below 20 %, red below 10 %     |

The charts show the same over time, with the limits as dashed lines. `free -m`
counts MiB, so the 200 MB floor is 200 MiB in the panel. _Unavailable_ in grey
means Node Exporter is not being scraped (or cannot read that disk), never
zero. A dip shorter than 15 seconds can fall between two scrapes. The row is
not per container: use `docker stats` for that. To read one deploy, choose the
time range around its purple restart marker.

The two range stats are the agreed exception to the five-minute rule: their
window is the displayed time range (`$__range`), and they count every
15-second scrape in it. Zoom to one deploy, between its restart markers, and
the lowest-available stat is that deploy's minimum, the lowest point of the
memory chart. Scrapes while Node Exporter was down do not count, so a value
from before the range never stands in for it. Down for the whole range, both
read _Unavailable_, never 0.

Node Exporter sees no host folder. It runs without privileges on a network it
shares with Prometheus only, and mounts two things read-only: the file
`/etc/hostname`, which is on the root file system, and an empty volume, which
is on the disk of the Docker volumes. Only the `cpu`, `loadavg`,
`meminfo` and `filesystem` collectors run.

### When memory falls below the floor

1. Note the time, the lowest value and whether a deploy was running. Take
   `free -m` and `docker stats --no-stream` while it lasts.
2. Stop monitoring. The applications keep running, and history and accounts
   stay:

   ```bash
   sudo mtogo-deploy.sh monitoring down
   ```

3. Check with `free -m` that `available` is back above 200 MB, and with
   `sudo mtogo-deploy.sh status` that every service is healthy. The dashboard is
   gone while monitoring is stopped.
4. Record the breach on
   [#183](https://github.com/DannyShayH/MTGO/issues/183) and reopen the hosting
   question with the team. Run `monitoring up` again only after that, for
   example with `STAGING_LOGS_ENABLED=0` (without Loki and Alloy). It recreates
   the backend when its exporter setting changed and starts a short
   configuration check, so do not run it while memory is low.

### When a disk is nearly full

Find what grew before removing anything:

```bash
df -h /
sudo docker system df -v | head -60
```

Prometheus stays within 512 MB. Loki has no disk quota, only its ingestion rate
and seven-day retention. Old application images and database backups are the
other candidates. If monitoring is the cause, stop it as above; removing its
volumes deletes history and accounts ([rollback](#rollback), step 4). Never
fill the disk of staging to test the colours; the
[local check](/MTGO/quality/local-request-monitoring/#host-cpu-memory-and-disk-182)
uses a disposable volume.

## Alert mails

Issue [#248](https://github.com/DannyShayH/MTGO/issues/248). Grafana e-mails
the team through Resend when one of four rules holds for its whole period.
It evaluates them every 30 seconds against Prometheus.

| Mail                     | Fires when                                                     | What it means and what to do                                                                                                                      |
| ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Host memory low          | Host memory available below 200 MB for 2 minutes               | The floor is breached. During a deploy, let it finish; otherwise [stop monitoring](#when-memory-falls-below-the-floor) and record it on #183      |
| Backend down             | `up{job="mtogo-backend"}` is 0 for 5 minutes, or has no series | The API is down or its exporter is off. Run `sudo mtogo-deploy.sh status`; after a failed release, [roll back](/MTGO/quality/staging-deployment/) |
| Backend failing requests | More than 10 % of completed responses are 5xx for 10 minutes   | The API answers but fails, usually because PostgreSQL, Redis or Tigris is gone. Read the approved application events                              |
| Disk nearly full         | Under 10 % free on either disk of the Host row for 10 minutes  | Loki and Prometheus share that disk. [Find what grew](#when-a-disk-is-nearly-full)                                                                |

Limits are the dashboard's: a mail and a red stat mean the same thing. The
5xx mail uses the **Server failures (5xx)** query, whose requirement is 0 %;
10 % for 10 minutes keeps a single failed request out of the inbox. A normal
release restart (about a minute) sends nothing. Each mail names the rule, its
value and the series labels (`job`, `instance`, and for a disk `device`,
`mountpoint`, `fstype`), with a link to this section; no Customer, Order or
request data. One mail per rule, repeated at most every 4 hours while it
fires, and one when it resolves. When Grafana cannot query Prometheus, it
sends one `DatasourceError` mail instead.

**Not covered:** when Grafana itself, or the whole Droplet, is down, nobody is
mailed. That needs a check from outside the Droplet.

### The Resend key

1. In Resend, **API Keys → Create API key**: name `grafana-staging`,
   permission **Sending access**, domain **corral.dk**. Never reuse
   `RESEND_API_KEY`: a leaked Grafana key can then only send from that domain,
   and replacing it never touches the backend.
2. Put it in `/srv/mtogo-staging/.env` as `GRAFANA_RESEND_API_KEY`, with
   the recipients in `GRAFANA_ALERT_RECIPIENTS`, then
   `sudo mtogo-deploy.sh monitoring up`. Neither value goes into Git, an
   issue or a chat: the repository and the docs site are public.
3. To rotate: create the new key, replace the value, run `monitoring up`,
   test the contact point, then revoke the old key in Resend.

Grafana logs in to `smtp.resend.com:587` as `resend` with the key as password
and requires STARTTLS. It sends as `monitoring@corral.dk`. Nothing new listens:
the connection goes out through Grafana's existing `loopback` network.
Without a key, Grafana and the applications keep running; the delivery fails
with `535 Missing password`, shown on the contact point.

### Testing the contact point

As `staging-admin`: **Alerting → Contact points → MTOGO team e-mail → Edit
→ Test**. A test mail arrives within a minute. If it does not, the error is
shown there; check the key, and with `sudo docker exec` that Grafana reaches
`smtp.resend.com:587`.

### Silencing during planned work

As `staging-admin`: **Alerting → Silences → New silence**, matcher
`alertname` equal to the rule (or `grafana_folder = MTOGO alerts` for all),
with an end time and a comment. Remove it when the work is done. Mails
already sent for a firing rule are not recalled.

### Who sees the alerts

`monitoring up` removes every permission of the `MTOGO alerts` folder, so only
`staging-admin` sees, edits or silences its rules. Viewers keep the dashboards,
and Grafana refuses them silences. Grafana caches a signed-in user's
permissions for a while, so a Viewer already signed in may still see the rules
until signing in again. Grafana without Enterprise does not let contact points
be hidden: a Viewer can read the recipient addresses (never the key, which is a
server setting).

## Capacity across deploys

Issue [#183](https://github.com/DannyShayH/MTGO/issues/183). The caps in
[Memory budget](#memory-budget) were set from estimates and two hand samples
on 25 November 2026 (288 MB available and 452 MB swap during a deploy, 540 MB
available at rest). This section turns a week of staging into the evidence for
keeping or changing them, with the full stack running
(`STAGING_LOGS_ENABLED=1`).

### Taking a reading

For each moment in the table below:

1. Start the container log in a second SSH session before the moment begins,
   and stop it with Ctrl+C when it is over:

   ```bash
   while sleep 5; do
     printf '%s available=%s MB\n' "$(date -u +%T)" "$(free -m | awk '/^Mem:/ {print $7}')"
     sudo docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' | grep mtogo
   done | tee ~/mtogo-capacity-<moment>.log
   ```

2. Print each container's peak from that log:

   ```bash
   awk '$2 ~ /iB$/ {
     v = $2; u = v; sub(/[0-9.]+/, "", u); sub(/[A-Za-z]+$/, "", v)
     if (u == "GiB") v *= 1024; else if (u == "KiB") v /= 1024
     if (v > peak[$1]) peak[$1] = v
   } END { for (c in peak) printf "%s %.0f MiB\n", c, peak[c] }' ~/mtogo-capacity-<moment>.log
   ```

3. On the **Host** row, set the time range to the moment (for a deploy,
   between its two restart markers) and read **Host memory available — lowest
   in the displayed range**, **Host swap used — most in the displayed range**
   and the lowest point of the **Host disk free** chart.

The moments:

- **Idle:** an hour without a deploy, a restart or test traffic.
- **Deploy:** a delivery from the Deploy workflow, from before the migration
  container starts until the new backend is healthy. Record at least two.
- **Loki compaction:** the compactor runs every 10 minutes. Take the log over
  20 minutes, and find the run in
  `sudo docker logs --since 20m mtogo-staging-monitoring-loki-1 2>&1 | grep -i compact`.
  After seven days of logs it also deletes, which is the heavier run.
- **Monitoring restart:** `sudo mtogo-deploy.sh monitoring update`, until
  Grafana answers again; Prometheus replays its write-ahead log on start.

### Capacity table

To be filled in by the repository admin. Memory in MiB as `free -m` and
`docker stats` print it; disk as the lowest free share.

| Moment (date, UTC time range) | Lowest available | Most swap | Disk free | prometheus | grafana | loki | alloy | node-exporter |
| ----------------------------- | ---------------- | --------- | --------- | ---------- | ------- | ---- | ----- | ------------- |
| Idle                          |                  |           |           |            |         |      |       |               |
| Deploy 1                      |                  |           |           |            |         |      |       |               |
| Deploy 2                      |                  |           |           |            |         |      |       |               |
| Loki compaction               |                  |           |           |            |         |      |       |               |
| Monitoring restart            |                  |           |           |            |         |      |       |               |

### Caps and floor

Decided from the table, not estimated. A cap stays when its container's peak
leaves headroom for garbage collection (its Go memory limit plus what it uses
outside the Go heap, about 100 MiB for Grafana). It is lowered when the peak
is far below it, which gives the host the difference. It is raised only when
the lowest available still stays at or above the floor with the higher cap. A
change goes to `deploy/monitoring/compose.staging.yaml` and the
[Memory budget](#memory-budget) in one commit.

| Limit                               | Now    | Measured peak | Decision | Reason |
| ----------------------------------- | ------ | ------------- | -------- | ------ |
| prometheus cap                      | 192 MB |               |          |        |
| grafana cap                         | 448 MB |               |          |        |
| loki cap                            | 256 MB |               |          |        |
| alloy cap                           | 160 MB |               |          |        |
| node-exporter cap                   | 48 MB  |               |          |        |
| Host floor (`available`, `free -m`) | 200 MB |               |          |        |

If any reading crossed the floor, record it and the team's hosting decision on
[#167](https://github.com/DannyShayH/MTGO/issues/167) before adding cost.

## Customer menu read and restaurant menu page

Issue #202 adds a collapsed row near the bottom of the dashboard to find where a slow
Customer menu read spends its time and what the Customer waits for.

- **Customer menu reads over 1 s** is the share of completed
  `GET /store/restaurants/:id/menu` responses above one second. The #202 target
  is below 5% in a window with real browsing.
- **Customer menu read p95, route and each part** draws the route's p95 next to
  `mtogo_menu_read_part_duration_seconds{part}` from the backend exporter:
  `restaurant`, `dish_prices`, `photos` (photo records and the cover),
  `photo_urls` (signing the published dishes' photo URLs), `food_information`,
  `food_rating` (the public food rating's one aggregate query, #284)
  and `whole_read`. `dish_prices` and `photos` run at the same time, so the
  parts do not add up. `whole_read` counts only reads that answer with a menu.
  The route p95 minus the `whole_read` p95 roughly shows time outside the menu
  step: middleware, the workflow engine and waiting for the event loop.
- **Restaurant menu page p95 server-side render** and **renders by kind** come
  from a second private exporter in the `storefront` container
  (`storefront-metrics:9465`, job `mtogo-storefront`), switched on by the same
  `STAGING_METRICS_ENABLED=1`. Like the backend exporter it listens only on the
  internal `mtogo-staging-metrics` network, publishes no port and has no Caddy
  route. Its histogram `mtogo_storefront_page_render_duration_seconds{route,kind}`
  measures `/[countryCode]/restaurants/[id]` from request start to the last
  byte; redirects are not counted. `kind` is `document`, `navigation`,
  `prefetch` or `action`; an `action`
  is a basket change that the page answers with a fresh render, and each render
  reads the menu again. The storefront needs a release with #202 and a deploy
  before its target shows UP.

A menu read over one second also writes one `menu.read.slow` log line
([logging](/MTGO/quality/logging/)) with each part in milliseconds, so a single
slow read can be explained:

```bash
docker compose -p mtogo-staging logs --since 15m backend | grep '"event":"menu.read.slow"'
```

To compare a window with the acceptance criterion, read the share panel and the
same command as in #202 for the request durations:

```bash
docker compose -p mtogo-staging logs --since 15m backend | grep '"path":"/store/restaurants/' | grep -o '"duration":[0-9.]*\|"timestamp":"[^"]*"' | paste - -
```

## Rollback

Each step is independent and leaves the application running. Do them in this
order to remove monitoring completely.

1. Stop Prometheus, Grafana, Node Exporter and, if they run, Loki and Alloy. History and accounts stay for a later
   `monitoring up`.

   ```bash
   sudo mtogo-deploy.sh monitoring down
   ```

2. Remove the Grafana site block from Caddy and reload it. The DNS record can
   go too.

3. Disable the exporter: set `STAGING_METRICS_ENABLED=0` in
   `/srv/mtogo-staging/.env`. It applies at the next deploy. To apply it now,
   recreate the backend (the API restarts for about a minute):

   ```bash
   sudo mtogo-deploy.sh compose up -d --wait backend
   ```

4. Only to discard history and accounts too: remove the volumes and the
   folder. The `mtogo-staging-metrics` network belongs to the application
   project; leave it.

   ```bash
   sudo docker volume rm mtogo-staging-monitoring_prometheus-data mtogo-staging-monitoring_grafana-data mtogo-staging-monitoring_node-exporter-disk
   sudo docker volume rm mtogo-staging-monitoring_loki-data mtogo-staging-monitoring_alloy-data   # if logs were on
   sudo rm -rf /srv/mtogo-monitoring
   ```

   To go back to the previous monitoring configuration instead, run
   `sudo mtogo-deploy.sh monitoring update <sha>` with the release it came from.
   Run `sudo mtogo-deploy.sh monitoring down` first: a release from before #182
   does not know Node Exporter, so it would leave that container running.

Check afterwards that the application is unaffected:
`sudo mtogo-deploy.sh status` shows every service healthy, and
`curl -I https://api.staging.example.org/health` returns 200.

## Troubleshooting

| Symptom                                    | Check/action                                                                                                                                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unknown command: monitoring`              | The installed deploy script is older: deploys never replace it. Re-install it from the live release commit ([staging deployment, step 4](/MTGO/quality/staging-deployment/#4-scripts)); `sudo mtogo-deploy.sh help \| grep monitoring` then lists the commands. |
| `release ... has no staging monitoring`    | That release predates #194; the installed configuration is unchanged. Use `monitoring up`, or `monitoring update <sha>` with a release that has it.                                                                                                             |
| Target DOWN                                | `STAGING_METRICS_ENABLED=1`, then `monitoring up` again (it recreates the backend). Check backend logs for the constant metrics warning. Never publish 9464.                                                                                                    |
| Host row Unavailable                       | `monitoring status`: Node Exporter must run. The release with #182 is installed only after `monitoring update`.                                                                                                                                                 |
| Caddy returns 502 for Grafana              | `monitoring status`; the Caddy upstream must match `STAGING_BIND_ADDRESS:STAGING_GRAFANA_PORT`. With Caddy in a container, use the `docker0` gateway address.                                                                                                   |
| `viewers` fails with "did not list"        | Grafana is not running (`monitoring status`), or `GRAFANA_ADMIN_PASSWORD` differs from the one Grafana stored on its first start.                                                                                                                               |
| `viewer-add` fails                         | The login already exists, or `GRAFANA_ADMIN_PASSWORD` differs from the one Grafana stored on its first start.                                                                                                                                                   |
| Admin password from `.env` does not work   | Reset Grafana to a new value and put the same value in `.env`: `openssl rand -hex 24 \| tee /dev/tty \| sudo docker exec -i mtogo-staging-monitoring-grafana-1 grafana cli admin reset-admin-password --password-from-stdin`.                                   |
| "Too many login attempts"                  | Brute-force protection locked the login for a few minutes. Wait, then sign in with the right password.                                                                                                                                                          |
| Grafana pages hang or `/login` returns 500 | `docker stats`: Grafana near its cap with steady CPU means garbage-collection thrashing, not a crash. Raise the cap (above) and check `available` stays above the floor.                                                                                        |
| A container restarts with exit code 137    | It reached its memory cap. Record `docker stats`, then raise the cap only within the floor above, or roll back.                                                                                                                                                 |
| Dashboard or data source missing           | Check Grafana's logs for provisioning errors, then `monitoring update` so all files come from one release.                                                                                                                                                      |

## Manual acceptance record

To be filled in by the repository admin. No secrets or passwords belong here.

| Reading or check                                             | Date and result                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `free -m` available before activation                        | 20 November 2026: 883 MB available of 1,963 MB; swap 194 of 2,047 MB. Immediately before `monitoring up`: 893 MB available; swap 195 MB                                                                                                                                                                                                                                                                                                  |
| `docker stats` before activation (MTOGO total)               | 20 November 2026: backend 260 MiB, storefront 124, partner 102, redis 8 (about 494 MiB)                                                                                                                                                                                                                                                                                                                                                  |
| `free -m` available after activation                         | 20 November 2026, right after `monitoring up`: 826 MB available (67 MB less); swap 207 MB                                                                                                                                                                                                                                                                                                                                                |
| `docker stats` prometheus / grafana after activation         | 20 November 2026: prometheus 49.9 MiB of 192 MiB (26%), grafana 187.5 MiB of 256 MiB (73%). MTOGO apps unchanged: backend 265, storefront 145, partner 102, redis 8 MiB                                                                                                                                                                                                                                                                  |
| Lowest `free -m` available during one deploy                 |                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `docker stats` at that moment                                |                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Whether every reading met the agreed floor of 200 MB (above) |                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Exporter, Prometheus and admin API unreachable (step 6)      |                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Viewer sees real traffic and an early rejection (step 6)     | 20 November 2026, about 18:55, #171 dashboard: UP — traffic observed, real traffic by route pattern (for example `GET /store/collections` 200, `GET /store/orders` 401, 404s), 0.081 req/s, 5xx 0.0%, p95 96 ms from 24 observations. Checked signed in as the admin (the page offered **Make editable**), not as a Viewer, and before the step 6 `curl` commands, so the Viewer sign-in and the `early_rejection` series are still open |
| Rollback steps 1 and 3 rehearsed, application unaffected     |                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Viewer accounts and acceptance (#181)

The repository admin creates one Viewer per team member with `viewer-add` and
hands over the first password through the password manager. Each member then
signs in once from their own machine and checks, as a Viewer:

1. After sign-in, check that you land on **MTOGO — backend API requests and
   process**. Change
   the traffic controls (**Low traffic below** and **High traffic above**): the
   panels follow. The dashboard offers no save or **Edit**, and
   **Connections → Data sources** and **Administration** are not available.
2. Open **MTOGO — approved application events** and put a request ID in
   **Request ID starts with**: send
   `curl -s -o /dev/null -w '%{http_code}\n' https://<api host>/partner/me -H 'x-request-id: viewer-<login>'`
   and search `viewer-<login>`
   ([approved application events](/MTGO/quality/approved-application-events/#staging-opt-in)).
   Only that request's events remain.

The admin then records, for the whole team:

3. From the internet, `https://<api host>/metrics` answers 404, no Prometheus,
   Loki or Alloy port answers, and `/admin` and `/api/admin` on the Grafana
   hostname answer 404. Run [step 6](#6-check-privacy-and-the-viewer), then:

   ```bash
   curl -s -o /dev/null -w '%{http_code} admin page\n' https://grafana.staging.example.org/admin
   nc -vz -w 5 <droplet-ip> 3100; nc -vz -w 5 <droplet-ip> 12345
   ```

   Expected: `404 admin page`, and both `nc` attempts fail.

4. `monitoring viewers` lists every member with role `Viewer`, and a
   sign-in time once they have signed in.
5. `viewer-remove` on a test login: `monitoring viewers` no longer lists it,
   and signing in with it fails.
6. Run by the CI identity, `monitoring viewers` is refused with
   `monitoring is for administrators only`.

Record dates and results only, never a password. A login is enough to name a
person.

| Team member (Grafana login) | Signed in, dashboard, controls, no save or data source (1) | Event search by request ID (2) |
| --------------------------- | ---------------------------------------------------------- | ------------------------------ |
|                             |                                                            |                                |

| Admin check (#181)                                            | Date and result |
| ------------------------------------------------------------- | --------------- |
| Exporter, Prometheus, Loki, Alloy and admin API closed (3)    |                 |
| `monitoring viewers` lists every member as Viewer (4)         |                 |
| `viewer-remove` removes a login; it can no longer sign in (5) |                 |
| `monitoring viewers` refused for the CI identity (6)          |                 |

Activation on 20 November 2026 (release `e6736400`): the Droplet still ran
the deploy script from before #194, so `help` listed no `monitoring` command.
Re-installing it from the release commit fixed that. `monitoring up` then
recreated the backend with the exporter on, created both volumes, pulled the
pinned images and reported Prometheus and Grafana healthy. The Droplet also
runs non-MTOGO containers (a Java service, PostgreSQL, a static site,
Watchtower and Caddy, about 200 MiB together), so record whole-host
`available`, not only the MTOGO containers. Grafana started at 73% of its cap;
watch it in the deploy reading and after a few days of use.

About 15 minutes later Grafana reached 253.9 MiB of 256 MiB with 28% CPU; the
site no longer loaded and `/login` returned 500 after 45 to 92 seconds. Host
`available` was 618 MB, load average 2.16, so the host itself was not
exhausted. The cap was raised to 448 MB in Git. Until a release carries it,
raise it on the running container (`monitoring update` would restore the cap
of the release it copies):

```bash
sudo docker update --memory 448m --memory-swap 448m mtogo-staging-monitoring-grafana-1
```

The same check showed the **5xx proportion** chart with a 0–10000% axis while
every value was 0%: the ratio panel had no axis bounds. #172 fixes it to
0–100%. The **p95 by route pattern** chart showed some routes near 4 s and
one near 9 s between 18:50 and 18:55 while the overall p95 later fell to
96 ms; identify those routes before treating it as a regression.

## Verification in the repository

Agent verification on 20 November 2026: both Compose files and the dashboard
parse, and the docs build passed. Docker is not available in the development
container used, so `monitoring up` runs `docker compose config` and
`promtool check config` on the Droplet before starting anything. The deploy
script passes `shellcheck`. The application code is unchanged: the exporter
and its tests are those of #169 and #170.

Agent verification for #180 on 25 November 2026: the changed deploy script
passes `bash -n` and `shellcheck`, and `monitoring-lifecycle.unit.spec.ts`
passes; each of its guards was seen failing on a deliberately broken Compose
file. Neither `monitoring update` nor the
[local rehearsal](/MTGO/quality/local-request-monitoring/#release-and-rollback-rehearsal-180)
ran here, because the development container has no Docker. The developer runs
the rehearsal and records it; staging activation stays with #183 and #184.

Agent verification for #181 on 26 November 2026: the deploy script passes
`bash -n` and `shellcheck`, and `grafana-viewers.unit.spec.ts` passes. The
spec sources the script with Grafana's API replaced by a recorded
`/api/org/users` answer, and each of its cases was seen failing on a
deliberately broken script. It does not show that staging Grafana answers;
the admin's check 4 above does. The accounts and the members' acceptance are
the developer's Droplet steps.

Agent verification for #183 on 26 November 2026: `host-metrics.unit.spec.ts`
and `dashboard-queries.unit.spec.ts` pass, each new expectation seen failing
first. The promtool cases for the two range stats (a deploy inside and an
earlier dip outside the range, Node Exporter down for part of the range with a
lower value still within the lookback, down for the whole range, and a host
without swap) have expected values worked out by hand: running promtool was
declined by the sandbox. The week of readings, the capacity table and the
decisions are the developer's Droplet steps.

Agent verification for #184 on 26 November 2026:
`requirements-strip.unit.spec.ts` and `dashboard-queries.unit.spec.ts` pass,
each new expectation seen failing first. They check that every stat of the
**Requirements** row reuses a query already in the promtool file and the
colours of its target, and links to its row in
[non-functional requirements and their metrics](/MTGO/quality/monitoring-requirements/).
Grafana did not run here (no Docker), so the Order submission stat's
route filter is first seen in the Viewer check on that page. `monitoring update`
and the team's acceptance are the developer's steps.

Agent verification for #248 on 29 November 2026: `promtool test rules` with
the pinned v3.16.0 image passes `alert-rules.test.yaml` (and still
`dashboard-queries.test.yaml`); a shorter pending period or "at or below" for
each limit was seen failing. `alert-rules.unit.spec.ts` passes. Against a
disposable Grafana 13.3.1 with fixture metrics, the provisioning loaded
without error; Host memory low fired after 2 minutes with
"Host memory available is 143.1MiB" and resolved when the fixture recovered;
Backend down fired after 5 minutes with an unreachable exporter; the 5xx rule
stayed quiet without traffic. Without a key, the contact point test and the
alert delivery failed with `535 Missing password` while Grafana stayed
healthy. After `close_alert_folder`, a Viewer got 403 on the folder and no
rules (after signing in again), could not create a silence, and could still
read the contact point. Delivery to a team address, the `git grep` check and
the Viewer check on staging are the developer's acceptance steps.
