import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { readComposeService } from "./compose-service"
import { flattenRows, readRequestDashboard } from "./dashboard"

// Alert mails through Resend (#248), checked at the configuration Grafana
// provisions. When each rule fires and resolves is the promtool file's oracle
// (tests/alert-rules.test.yaml); delivery is the runbook's check on staging.
const root = join(__dirname, "../../../../..")
const read = (path: string) => readFileSync(join(root, path), "utf8")
const alerting = "deploy/monitoring/grafana/provisioning/alerting"
const rulesFile = read(`${alerting}/rules.yaml`)
const contactPoints = read(`${alerting}/contact-points.yaml`)
const policies = read(`${alerting}/policies.yaml`)
const promtoolRules = read("deploy/monitoring/tests/alert-rules.yaml")
const promtoolTests = read("deploy/monitoring/tests/alert-rules.test.yaml")
const stacks = [
  "deploy/monitoring/compose.yaml",
  "deploy/monitoring/compose.staging.yaml",
]

/** A single-quoted YAML scalar, or a plain one, as written in these files. */
const unquote = (value: string) =>
  value.startsWith("'") ? value.slice(1, -1).replace(/''/g, "'") : value

type GrafanaRule = {
  title: string
  expr: string
  op: string
  param: number
  pending: string
  noData: string
  annotations: string
}

function listGrafanaRules(): GrafanaRule[] {
  return rulesFile
    .split(/^ {6}- uid: /m)
    .slice(1)
    .map((block) => ({
      title: block.match(/^ {8}title: (.+)$/m)![1],
      expr: unquote(block.match(/^ {14}expr: (.+)$/m)![1]),
      op: block.match(/^ {20}type: (\w+)$/m)![1],
      param: Number(block.match(/^ {20}params: \[([^\]]+)\]$/m)![1]),
      pending: block.match(/^ {8}for: (\S+)$/m)![1],
      noData: block.match(/^ {8}noDataState: (\S+)$/m)![1],
      annotations: block.split(/^ {8}annotations:\n/m)[1] ?? "",
    }))
}

function listPromtoolRules() {
  return promtoolRules
    .split(/^ {6}- alert: /m)
    .slice(1)
    .map((block) => ({
      title: block.split("\n")[0],
      expr: unquote(block.match(/^ {8}expr: (.+)$/m)![1]),
      pending: block.match(/^ {8}for: (\S+)$/m)![1],
    }))
}

const rules = listGrafanaRules()
const findRule = (title: string) => rules.find((rule) => rule.title === title)!
const OPERATORS: Record<string, string> = { lt: "<", gt: ">" }

describe("alert rules", () => {
  it("are the four agreed failures", () => {
    expect(rules.map(({ title }) => title)).toEqual([
      "Host memory low",
      "Backend down",
      "Backend failing requests",
      "Disk nearly full",
    ])
  })

  // Grafana's query A followed by its threshold B is the promtool expression.
  it.each(rules)(
    "$title is the promtool-tested rule, with the same pending period",
    ({ title, expr, op, param, pending }) => {
      const tested = listPromtoolRules().find((rule) => rule.title === title)
      expect(tested).toEqual({
        title,
        expr: `${expr} ${OPERATORS[op]} ${param}`,
        pending,
      })
    },
  )

  it("evaluates on the same interval as the promtool group", () => {
    expect(rulesFile).toMatch(/^ {4}interval: 30s$/m)
    expect(promtoolRules).toMatch(/^ {4}interval: 30s$/m)
    expect(promtoolTests).toMatch(/^evaluation_interval: 30s$/m)
  })

  it.each(rules.map(({ title }) => title))(
    "%s has promtool cases that fire and cases that do not",
    (title) => {
      const cases = promtoolTests.split(`- alertname: ${title}\n`).slice(1)
      const fires = cases.filter((text) => /^ {8}exp_alerts:\n/m.test(text))
      const quiet = cases.filter((text) => /^ {8}exp_alerts: \[\]/m.test(text))
      expect(fires.length).toBeGreaterThan(0)
      expect(quiet.length).toBeGreaterThan(0)
    },
  )

  it.each([
    {
      title: "Host memory low",
      pending: "2m",
      reason: "the agreed deploy dip",
    },
    {
      title: "Backend down",
      pending: "5m",
      reason: "longer than a release restart",
    },
    {
      title: "Backend failing requests",
      pending: "10m",
      reason: "a single 5xx never mails",
    },
    { title: "Disk nearly full", pending: "10m", reason: "no flapping" },
  ])("$title waits $pending ($reason)", ({ title, pending }) => {
    expect(findRule(title).pending).toBe(pending)
  })

  // Limits are the dashboard's, so a mail and a red stat mean the same thing.
  describe("shares its limit with the dashboard", () => {
    const panels = flattenRows(readRequestDashboard().panels)
    const findStat = (title: string) =>
      panels.find((panel) => panel.type === "stat" && panel.title === title)!
    /** Where red ends: the value of the step after it. */
    const redUntil = (title: string) => {
      const steps = findStat(title).fieldConfig!.defaults.thresholds!.steps
      return steps[steps.findIndex(({ color }) => color === "red") + 1].value
    }

    it("memory: below the 200 MB floor", () => {
      expect(findRule("Host memory low")).toMatchObject({
        op: "lt",
        param: redUntil("Host memory available"),
      })
      expect(findRule("Host memory low").expr).toBe(
        'node_memory_MemAvailable_bytes{job="mtogo-node"}',
      )
    })

    it("disk: below 10 % on either disk the Host row shows", () => {
      for (const title of [
        "Host disk free — root file system",
        "Host disk free — Docker volumes",
      ])
        expect(findRule("Disk nearly full")).toMatchObject({
          op: "lt",
          param: redUntil(title),
        })
      expect(findRule("Disk nearly full").expr).toContain(
        'mountpoint=~"/host/(root|docker-volumes)"',
      )
    })

    it("5xx: the Server failures query verbatim, above 10 %", () => {
      expect(findRule("Backend failing requests")).toMatchObject({
        expr: findStat("Server failures (5xx)").targets![0].expr,
        op: "gt",
        param: 0.1,
      })
    })
  })

  it.each([
    { title: "Host memory low", noData: "OK", reason: "exporter down" },
    { title: "Backend down", noData: "Alerting", reason: "target gone" },
    { title: "Backend failing requests", noData: "OK", reason: "no traffic" },
    { title: "Disk nearly full", noData: "OK", reason: "exporter down" },
  ])("$title is $noData without data ($reason)", ({ title, noData }) => {
    expect(findRule(title).noData).toBe(noData)
  })

  // Grafana expands $NAME in provisioning files, which would empty $values
  // or $labels in a template; the templates use .Values and .Labels instead.
  it("uses no $ in templates", () => {
    for (const { annotations } of rules) expect(annotations).not.toContain("$")
  })

  // No personal data in mail: only the bounded series labels.
  it("adds no labels and names only bounded ones in its text", () => {
    expect(rulesFile).not.toMatch(/^ {8}labels:/m)
    const named = [...rulesFile.matchAll(/\.Labels "(\w+)"/g)].map(([, n]) => n)
    for (const label of named)
      expect(["job", "instance", "device", "mountpoint", "fstype"]).toContain(
        label,
      )
    for (const { annotations } of rules)
      expect(annotations).not.toMatch(/order|customer|request_id/i)
  })

  it("links every mail to a runbook section on the docs site", () => {
    for (const { title, annotations } of rules)
      expect([title, annotations]).toEqual([
        title,
        expect.stringMatching(
          /runbook_url: https:\/\/dannyshayh\.github\.io\/MTGO\/quality\/staging-request-monitoring\/#[a-z-]+\n/,
        ),
      ])
  })
})

describe("contact point and policy", () => {
  it("mails the addresses from .env, never addresses in Git", () => {
    expect(contactPoints).toContain("addresses: ${GRAFANA_ALERT_RECIPIENTS}\n")
    for (const file of [contactPoints, policies, rulesFile])
      expect(file).not.toContain("@")
  })

  it("sends one mail per rule, at most every 4 hours, and a resolved mail", () => {
    expect(policies).toContain("receiver: MTOGO team e-mail\n")
    expect(policies).toContain("group_by: [grafana_folder, alertname]\n")
    expect(policies).toContain("repeat_interval: 4h\n")
    expect(contactPoints).toContain("disableResolveMessage: false\n")
  })
})

describe("Grafana's SMTP settings", () => {
  it.each(stacks)("%s sends through Resend over STARTTLS", (file) => {
    const grafana = readComposeService(read(file), "grafana")
    expect(grafana).toContain('GF_SMTP_ENABLED: "true"\n')
    expect(grafana).toContain("GF_SMTP_HOST: smtp.resend.com:587\n")
    expect(grafana).toContain("GF_SMTP_USER: resend\n")
    expect(grafana).toContain("GF_SMTP_STARTTLS_POLICY: MandatoryStartTLS\n")
    expect(grafana).toContain('GF_SMTP_SKIP_VERIFY: "false"\n')
  })

  // A key of its own, so a leak never touches the backend's, and optional, so
  // Grafana runs and shows the failed delivery without it.
  it.each(stacks)("%s reads its own optional key from .env", (file) => {
    const grafana = readComposeService(read(file), "grafana")
    expect(grafana).toContain("GF_SMTP_PASSWORD: ${GRAFANA_RESEND_API_KEY:-}\n")
    expect(grafana).not.toContain("${RESEND_API_KEY")
  })

  it("requires the recipients on staging only", () => {
    expect(readComposeService(read(stacks[1]), "grafana")).toContain(
      "GRAFANA_ALERT_RECIPIENTS: ${GRAFANA_ALERT_RECIPIENTS:?",
    )
    expect(readComposeService(read(stacks[0]), "grafana")).toContain(
      "GRAFANA_ALERT_RECIPIENTS: ${GRAFANA_ALERT_RECIPIENTS:-alerts@example.invalid}\n",
    )
  })

  it.each(stacks)("%s provisions the alerting folder read-only", (file) => {
    expect(readComposeService(read(file), "grafana")).toContain(
      "- ./grafana/provisioning/alerting:/etc/grafana/provisioning/alerting:ro\n",
    )
  })

  it.each(["deploy/monitoring/.env.template", "deploy/staging/.env.template"])(
    "%s names the key and recipients without values",
    (file) => {
      const template = read(file)
      expect(template).toMatch(/^GRAFANA_RESEND_API_KEY=$/m)
      expect(template).toMatch(/^GRAFANA_ALERT_RECIPIENTS=$/m)
    },
  )
})

// `mtogo-deploy.sh monitoring up` checks the recipients and closes the alert
// folder to Viewers. Sourced with Grafana's HTTP API replaced, so this shows
// the calls, not that Grafana honours them; the runbook checks that.
const script = join(root, "deploy/staging/mtogo-deploy.sh")
const runScript = (lines: string[], env: Record<string, string> = {}) =>
  spawnSync(
    "bash",
    ["-c", [`source "${script}"`, "sleep() { :; }", ...lines].join("\n")],
    { encoding: "utf8", env: { PATH: process.env.PATH, ...env } },
  )

describe("recipient check", () => {
  const check = (value: string) =>
    runScript(
      [`env_value() { printf '%s' "$RECIPIENTS"; }`, "check_alert_env"],
      { RECIPIENTS: value },
    ).status

  it.each([
    { value: "a@corral.dk", ok: true, reason: "EP: one address" },
    { value: "a@corral.dk,b@x.org", ok: true, reason: "EP: two addresses" },
    { value: "a@corral.dk, b@x.org", ok: false, reason: "EP invalid: a space" },
    { value: "a@corral.dk,", ok: false, reason: "BVA: a trailing comma" },
    { value: "corral.dk", ok: false, reason: "EP invalid: no @" },
    { value: "a@@corral.dk", ok: false, reason: "EP invalid: two @" },
  ])("$value is ok: $ok ($reason)", ({ value, ok }) => {
    expect(check(value) === 0).toBe(ok)
  })
})

describe("closing the alert folder", () => {
  const folders = JSON.stringify([
    { id: 1, uid: "dash1", title: "MTOGO" },
    { id: 2, uid: "alert9", title: "MTOGO alerts" },
  ])
  let runs = 0
  const run = (response: string) =>
    runScript(
      [
        `grafana_api() { printf '%s %s %s\\n' "$1" "$2" "\${3:-}" >> "$CALLS"; [[ $1 == GET ]] && printf '%s' "$FOLDERS"; return 0; }`,
        `close_alert_folder; cat "$CALLS"`,
      ],
      {
        FOLDERS: response,
        CALLS: join(tmpdir(), `alert-folder-calls-${process.pid}-${++runs}`),
      },
    )

  it("removes every permission of the alert folder, and only that folder", () => {
    const { status, stdout } = run(folders)
    expect(status).toBe(0)
    expect(stdout.trim().split("\n")).toEqual([
      "GET /api/folders ",
      'POST /api/folders/alert9/permissions {"items":[]}',
    ])
  })

  it("fails loudly when the rules were never provisioned", () => {
    const { status, stderr } = run(
      JSON.stringify([{ uid: "d", title: "MTOGO" }]),
    )
    expect(status).toBe(1)
    expect(stderr).toContain('Grafana has no folder "MTOGO alerts"')
  })
})
