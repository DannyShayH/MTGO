import { once } from "node:events"
import { createServer, request, Server } from "node:http"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { JOURNEY_ROUTES } from "../journey-routes"
import { startRequestMetrics } from "../request-metrics"

async function listen(server: Server) {
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  return (server.address() as { port: number }).port
}

async function freePort() {
  const server = createServer()
  const port = await listen(server)
  await new Promise<void>((resolve) => server.close(() => resolve()))
  return port
}

const portCases = [
  { value: NaN, valid: false, reason: "EP: not a number" },
  { value: Infinity, valid: false, reason: "EP: non-finite value" },
  { value: -1, valid: false, reason: "EP: negative integer" },
  { value: 0, valid: false, reason: "BVA: below the minimum port" },
  { value: 1, valid: true, reason: "BVA: minimum port" },
  { value: 2, valid: true, reason: "BVA: above the minimum port" },
  { value: 9464.5, valid: false, reason: "EP: fractional value" },
  { value: 65534, valid: true, reason: "BVA: below the maximum port" },
  { value: 65535, valid: true, reason: "BVA: maximum port" },
  { value: 65536, valid: false, reason: "BVA: above the maximum port" },
]

describe("request metrics listener configuration", () => {
  it.each([
    ...["port", "apiPort"].flatMap((field) =>
      portCases.map(({ value, valid, reason }) => ({
        port: 9464,
        apiPort: 9000,
        [field]: value,
        valid,
        reason: `${field}: ${reason}`,
      })),
    ),
    {
      port: 9464,
      apiPort: 9464,
      valid: false,
      reason: "DT: individually valid ports must use different listeners",
    },
  ])("$reason", ({ port, apiPort, valid }) => {
    // Keep validation real while avoiding privileged or occupied boundary ports.
    const bind = jest
      .spyOn(Server.prototype, "listen")
      .mockImplementation(function () {
        return this
      })
    let stop: (() => void) | undefined
    const start = () => {
      stop = startRequestMetrics({
        host: "127.0.0.1",
        port,
        apiPort,
        warn: jest.fn(),
      })
    }
    try {
      if (valid) {
        expect(start).not.toThrow()
        expect(bind).toHaveBeenCalledWith(port, "127.0.0.1")
      } else {
        expect(start).toThrow("Invalid metrics listener configuration")
        expect(bind).not.toHaveBeenCalled()
      }
    } finally {
      stop?.()
      bind.mockRestore()
    }
  })
})

describe("private request metrics HTTP boundary", () => {
  let app: Server
  let apiPort: number
  let port: number
  let stop: () => void
  const warn = jest.fn()

  beforeEach(async () => {
    app = createServer((req, res) => {
      // Mirrors Express's documented decoration of the same request object.
      const route = req.headers["test-route"]
      if (route === "regexp") Object.assign(req, { route: { path: /^\/x$/ } })
      else if (route) Object.assign(req, { route: { path: route } })
      if (req.url?.startsWith("/store/products/interrupted")) {
        res.writeHead(200)
        res.write("partial")
        return
      }
      if (req.url?.startsWith("/partner/orders/stream")) {
        const refused = Number(req.headers["test-status"] || 0)
        if (refused) return res.writeHead(refused).end("refused")
        // Established like the kitchen feed: headers and a first event.
        res.writeHead(200, { "content-type": "text/event-stream" })
        res.write("event: ready\ndata: {}\n\n")
        const endAfter = Number(req.headers["test-end-after"] || 0)
        if (endAfter) setTimeout(() => res.end(), endAfter)
        return
      }
      // The final status can differ from an earlier handler's tentative status.
      res.statusCode = 200
      const respond = () =>
        res
          .writeHead(Number(req.headers["test-status"] || 200))
          .end("synthetic")
      const delay = Number(req.headers["test-delay"] || 0)
      if (delay) setTimeout(respond, delay)
      else respond()
    })
    apiPort = await listen(app)
    port = await freePort()
    warn.mockClear()
    stop = startRequestMetrics({ host: "127.0.0.1", port, apiPort, warn })
  })

  afterEach(async () => {
    stop()
    app.closeAllConnections()
    await new Promise<void>((resolve) => app.close(() => resolve()))
  })

  const scrape = async () => {
    const response = await fetch(`http://127.0.0.1:${port}/metrics`)
    expect(response.headers.get("content-type")).toContain("text/plain")
    expect(response.status).toBe(200)
    return response.text()
  }
  // Process series change on every scrape; request series change only on use.
  const requestSeries = (metrics: string) =>
    metrics
      .split("\n")
      .filter((line) => line.includes("mtogo_http_"))
      .join("\n")

  it("starts every journey route's success count and duration at 0, so the first request after a deploy is counted (#285)", async () => {
    const metrics = await scrape()
    for (const { method, route } of JOURNEY_ROUTES) {
      expect(metrics).toContain(
        `mtogo_http_requests_total{method="${method}",route="${route}",status="200"} 0`,
      )
      expect(metrics).toContain(
        `mtogo_http_request_duration_seconds_count{method="${method}",route="${route}"} 0`,
      )
    }
    await fetch(`http://127.0.0.1:${apiPort}/store/carts/cart_1/complete`, {
      method: "POST",
      headers: { "test-route": "/store/carts/:id/complete" },
    })
    expect(await scrape()).toContain(
      'mtogo_http_requests_total{method="POST",route="/store/carts/:id/complete",status="200"} 1',
    )
  })

  it.each([
    { status: 200, reason: "EP: completed read" },
    { status: 401, reason: "EP: rejected read uses final status" },
    { status: 500, reason: "EP: server failure uses final status" },
  ])("$reason", async ({ status }) => {
    await scrape()
    await fetch(`http://127.0.0.1:${apiPort}/store/products?secret=discard`, {
      headers: {
        "test-status": String(status),
        "test-route": "/store/products",
      },
    })
    const metrics = await scrape()
    expect(metrics).toContain(
      `mtogo_http_requests_total{method="GET",route="/store/products",status="${status}"} 1`,
    )
    expect(metrics).not.toContain("secret")
    expect(requestSeries(await scrape())).toBe(requestSeries(metrics))
  })

  it("exports a completed response duration in seconds with buckets including the 2s and 5s boundaries", async () => {
    await scrape()
    await fetch(`http://127.0.0.1:${apiPort}/store/products?secret=discard`, {
      headers: { "test-route": "/store/products", "test-delay": "300" },
    })
    const metrics = await scrape()
    const series =
      'mtogo_http_request_duration_seconds_bucket{le="%s",method="GET",route="/store/products"}'
    const bucket = (le: string) =>
      Number(
        metrics
          .split("\n")
          .find((line) => line.startsWith(series.replace("%s", le) + " "))
          ?.split(" ")[1],
      )
    expect(
      metrics
        .split("\n")
        .filter(
          (line) =>
            line.startsWith("mtogo_http_request_duration_seconds_bucket{") &&
            line.includes('route="/store/products"'),
        )
        .map((line) => line.match(/le="([^"]+)"/)?.[1]),
    ).toEqual([
      "0.005",
      "0.01",
      "0.025",
      "0.05",
      "0.1",
      "0.25",
      "0.5",
      "1",
      "2",
      "5",
      "10",
      "+Inf",
    ])
    // The handler waited about 300 ms, so the 0.25 s and lower buckets stay empty.
    expect(bucket("0.25")).toBe(0)
    expect(bucket("2")).toBe(1)
    expect(bucket("5")).toBe(1)
    expect(bucket("+Inf")).toBe(1)
    expect(metrics).toMatch(
      /mtogo_http_request_duration_seconds_count\{method="GET",route="\/store\/products"\} 1/,
    )
    const sum = Number(
      metrics.match(
        /mtogo_http_request_duration_seconds_sum\{method="GET",route="\/store\/products"\} (\S+)/,
      )?.[1],
    )
    // Node timers use libuv's millisecond loop clock, so a 300 ms wait can
    // measure a fraction of a millisecond short by hrtime (0.2999 s on CI).
    expect(sum).toBeGreaterThanOrEqual(0.29)
    expect(sum).toBeLessThan(10)
    expect(metrics).not.toContain("secret")
  })

  it("aggregates different IDs into one product detail series", async () => {
    await scrape()
    for (const path of [
      "/store/products/secret-one?q=secret-query",
      "/store/products/secret-two",
    ])
      await fetch(`http://127.0.0.1:${apiPort}${path}`, {
        headers: { "test-route": "/store/products/:id" },
      })
    const metrics = await scrape()
    expect(metrics).toContain(
      'method="GET",route="/store/products/:id",status="200"} 2',
    )
    expect(metrics).not.toContain("secret")
  })

  it.each([
    {
      path: "/store/products?secret=query",
      method: "GET",
      route: "/store/products",
      expectedLabels: 'method="GET",route="/store/products",status="200"',
      reason: "EP: query strings are discarded from a matched pattern",
    },
    {
      path: "/store/products",
      method: "POST",
      route: "/store/products",
      expectedLabels: 'method="POST",route="/store/products",status="200"',
      reason: "EP: an allowed method keeps its label",
    },
    {
      path: "/store/products",
      method: "PROPFIND",
      route: "/store/products",
      expectedLabels: 'method="OTHER",route="/store/products",status="200"',
      reason: "EP: methods outside the allowlist are grouped",
    },
    {
      path: "/x",
      method: "GET",
      route: "regexp",
      expectedLabels: 'method="GET",route="/^\\\\/x$/",status="200"',
      reason: "EP: a registered regular-expression matcher is a bounded label",
    },
    {
      path: "/store/unknown-secret",
      method: "GET",
      status: 404,
      expectedLabels: 'method="GET",route="unmatched",status="404"',
      reason: "EP: no matched route and 404 is the unmatched category",
    },
    {
      path: "/store/products?secret=missing-key",
      method: "GET",
      status: 400,
      expectedLabels: 'method="GET",route="early_rejection",status="400"',
      reason: "EP: a refusal before any route match is an early rejection",
    },
    {
      path: "/store/products",
      method: "OPTIONS",
      status: 204,
      expectedLabels: 'method="OPTIONS",route="unrouted",status="204"',
      reason: "EP: a successful response with no matched route is unrouted",
    },
    {
      path: "/store/redirect-secret",
      method: "GET",
      status: 399,
      expectedLabels: 'method="GET",route="unrouted",status="399"',
      reason: "BVA: below the refusal boundary is still unrouted",
    },
    {
      path: "/store/products?secret=forbidden",
      method: "GET",
      status: 403,
      expectedLabels: 'method="GET",route="early_rejection",status="403"',
      reason: "EP: a non-404 refusal before any route match is early",
    },
    {
      path: "/store/products?secret=refused",
      method: "GET",
      status: 400,
      expectedLabels: 'method="GET",route="early_rejection",status="400"',
      reason: "BVA: the refusal boundary is an early rejection",
    },
    {
      path: "/partner/orders/stream",
      method: "GET",
      route: "/partner/orders/stream",
      status: 300,
      expectedLabels:
        'method="GET",route="/partner/orders/stream",status="300"',
      reason: "BVA: above the successful range is not an established stream",
    },
    {
      path: "/partner/orders/stream",
      method: "GET",
      route: "/partner/orders/stream",
      status: 299,
      reason: "BVA: the top of the successful range is an established stream",
    },
    {
      path: "/partner/orders/stream",
      method: "GET",
      status: 401,
      expectedLabels: 'method="GET",route="early_rejection",status="401"',
      reason: "EP: a stream refused before establishment keeps its outcome",
    },
    {
      path: "/partner/orders/stream?secret=1",
      method: "GET",
      route: "/partner/orders/stream",
      reason: "EP: an established stream is excluded",
    },
    {
      path: "/store/orders/order_01ABC/tracking/stream",
      method: "GET",
      route: "/store/orders/:id/tracking/stream",
      reason: "EP: an established Customer tracking stream is excluded",
    },
    {
      path: "/health",
      method: "GET",
      reason: "EP: health traffic is excluded",
    },
    {
      path: "/app",
      method: "GET",
      reason: "EP: the Admin entry page is excluded",
    },
    {
      path: "/app/assets/secret.js",
      method: "GET",
      reason: "EP: Admin assets are excluded",
    },
    {
      path: "/static/secret.jpg",
      method: "GET",
      reason: "EP: static traffic is excluded",
    },
    {
      path: "/metrics",
      method: "GET",
      reason: "EP: API metrics path is excluded",
    },
  ])("$reason", async ({ path, method, route, status, expectedLabels }) => {
    const baseline = await scrape()
    const headers: Record<string, string> = {
      "test-status": String(status ?? 200),
    }
    if (route) headers["test-route"] = route
    await new Promise<void>((resolve, reject) => {
      request(
        `http://127.0.0.1:${apiPort}${path}`,
        { method, headers },
        (res) => {
          res.resume()
          res.on("end", resolve)
        },
      )
        .on("error", reject)
        .end()
    })
    const metrics = await scrape()
    if (expectedLabels) expect(metrics).toContain(`{${expectedLabels}} 1`)
    else expect(requestSeries(metrics)).toBe(requestSeries(baseline))
    expect(metrics).not.toMatch(/secret|PROPFIND/)
  })

  it("excludes a product-shaped request to the exporter listener", async () => {
    const baseline = await scrape()
    await fetch(`http://127.0.0.1:${port}/store/products`)
    expect(requestSeries(await scrape())).toBe(requestSeries(baseline))
  })

  const value = (metrics: string, series: string) =>
    Number(
      metrics
        .split("\n")
        .find((line) => line.startsWith(`${series} `))
        ?.split(" ")[1] ?? NaN,
    )
  const ACTIVE = 'mtogo_sse_connections_active{route="/partner/orders/stream"}'
  const closed = (outcome: string) =>
    `mtogo_sse_connections_closed_total{route="/partner/orders/stream",outcome="${outcome}"}`

  /** Opens a stream and resolves once its first event has arrived. */
  const openStream = (headers: Record<string, string> = {}) =>
    new Promise<{ status: number; close: () => void; ended: Promise<void> }>(
      (resolve, reject) => {
        const req = request(
          `http://127.0.0.1:${apiPort}/partner/orders/stream?secret=1`,
          { headers },
          (res) => {
            const ended = new Promise<void>((done) => res.on("close", done))
            res.once("data", () =>
              resolve({
                status: res.statusCode!,
                close: () => req.destroy(),
                ended,
              }),
            )
          },
        ).on("error", (error) => {
          if (!req.destroyed) reject(error)
        })
        req.end()
      },
    )

  it("exports zero active streams, terminations and interruptions before any traffic", async () => {
    const metrics = await scrape()
    expect(value(metrics, ACTIVE)).toBe(0)
    expect(value(metrics, closed("disconnected"))).toBe(0)
    expect(value(metrics, closed("server_ended"))).toBe(0)
    // A request interrupted before routing is the likeliest first interruption;
    // without a baseline its first increment is invisible to increase().
    expect(
      value(
        metrics,
        'mtogo_http_requests_interrupted_total{method="GET",route="unrouted"}',
      ),
    ).toBe(0)
    expect(metrics).toContain("# TYPE mtogo_sse_connections_active gauge\n")
    expect(metrics).toContain(
      "# TYPE mtogo_sse_connections_closed_total counter\n",
    )
    expect(metrics).toContain(
      "# TYPE mtogo_http_requests_interrupted_total counter\n",
    )
  })

  it("follows an established stream's real lifecycle until the client disconnects", async () => {
    const baseline = await scrape()
    const first = await openStream()
    const second = await openStream()
    expect(first.status).toBe(200)
    const open = await scrape()
    expect(value(open, ACTIVE)).toBe(2)
    first.close()
    await first.ended
    // The server notices the disconnect asynchronously.
    await new Promise((resolve) => setTimeout(resolve, 50))
    const after = await scrape()
    expect(value(after, ACTIVE)).toBe(1)
    expect(value(after, closed("disconnected"))).toBe(1)
    expect(value(after, closed("server_ended"))).toBe(0)
    second.close()
    await second.ended
    await new Promise((resolve) => setTimeout(resolve, 50))
    const done = await scrape()
    expect(value(done, ACTIVE)).toBe(0)
    expect(value(done, closed("disconnected"))).toBe(2)
    // Stream lifetimes never enter ordinary totals, durations or interruptions.
    expect(requestSeries(done)).toBe(requestSeries(baseline))
    expect(done).not.toContain("secret")
  })

  it("records a stream the server ends once, as server ended", async () => {
    const baseline = await scrape()
    const stream = await openStream({ "test-end-after": "20" })
    await stream.ended
    await new Promise((resolve) => setTimeout(resolve, 50))
    const metrics = await scrape()
    expect(value(metrics, ACTIVE)).toBe(0)
    expect(value(metrics, closed("server_ended"))).toBe(1)
    expect(value(metrics, closed("disconnected"))).toBe(0)
    expect(requestSeries(metrics)).toBe(requestSeries(baseline))
  })

  it("keeps a refused stream as an ordinary response, never an active stream", async () => {
    const response = await fetch(
      `http://127.0.0.1:${apiPort}/partner/orders/stream`,
      { headers: { "test-status": "401" } },
    )
    expect(response.status).toBe(401)
    const metrics = await scrape()
    expect(value(metrics, ACTIVE)).toBe(0)
    expect(value(metrics, closed("disconnected"))).toBe(0)
    expect(value(metrics, closed("server_ended"))).toBe(0)
    expect(metrics).toContain(
      'mtogo_http_requests_total{method="GET",route="early_rejection",status="401"} 1',
    )
  })

  it("counts an interrupted ordinary request once, with no status or duration", async () => {
    await scrape()
    await new Promise<void>((resolve, reject) => {
      const req = request(
        `http://127.0.0.1:${apiPort}/store/products/interrupted?secret=1`,
        { headers: { "test-route": "/store/products/:id" } },
        (res) => {
          res.once("data", () => {
            res.destroy()
            resolve()
          })
        },
      ).on("error", (error) => {
        if (!req.destroyed) reject(error)
      })
      req.end()
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    const metrics = await scrape()
    expect(metrics).toContain(
      'mtogo_http_requests_interrupted_total{method="GET",route="/store/products/:id"} 1',
    )
    expect(metrics).not.toMatch(
      /mtogo_http_requests_interrupted_total\{[^}]*status/,
    )
    expect(metrics).not.toMatch(/mtogo_http_requests_total\{[^}]*\} [1-9]/)
    expect(metrics).not.toMatch(
      /mtogo_http_request_duration_seconds_count\{[^}]*\} [1-9]/,
    )
    expect(metrics).not.toContain("secret")
  })

  it("groups an interruption before any route matched as unrouted", async () => {
    await scrape()
    await new Promise<void>((resolve, reject) => {
      const req = request(
        `http://127.0.0.1:${apiPort}/store/products/interrupted`,
        (res) => {
          res.once("data", () => {
            res.destroy()
            resolve()
          })
        },
      ).on("error", (error) => {
        if (!req.destroyed) reject(error)
      })
      req.end()
    })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(await scrape()).toContain(
      'mtogo_http_requests_interrupted_total{method="GET",route="unrouted"} 1',
    )
  })

  it("gives every request exactly one outcome when the client disconnects as the response finishes", async () => {
    await scrape()
    const attempts = 30
    await Promise.all(
      Array.from(
        { length: attempts },
        () =>
          new Promise<void>((resolve) => {
            const req = request(
              `http://127.0.0.1:${apiPort}/store/products`,
              { headers: { "test-route": "/store/products" } },
              (res) => {
                // Disconnect on the first byte, racing the server's finish.
                res.once("data", () => req.destroy())
                res.on("close", resolve)
              },
            ).on("error", () => resolve())
            req.end()
          }),
      ),
    )
    await new Promise((resolve) => setTimeout(resolve, 100))
    const metrics = await scrape()
    const completed = value(
      metrics,
      'mtogo_http_requests_total{method="GET",route="/store/products",status="200"}',
    )
    const interrupted =
      value(
        metrics,
        'mtogo_http_requests_interrupted_total{method="GET",route="/store/products"}',
      ) || 0
    expect(completed + interrupted).toBe(attempts)
    expect(
      value(
        metrics,
        'mtogo_http_request_duration_seconds_count{method="GET",route="/store/products"}',
      ),
    ).toBe(completed)
    expect(metrics).not.toMatch(/status="5\d\d"/)
  })

  it("does not turn an interrupted response into a completed status", async () => {
    await scrape()
    await new Promise<void>((resolve, reject) => {
      request(
        `http://127.0.0.1:${apiPort}/store/products/interrupted`,
        (res) => {
          res.once("data", () => {
            res.destroy()
            resolve()
          })
        },
      )
        .on("error", reject)
        .end()
    })
    const metrics = await scrape()
    expect(metrics).not.toMatch(/status="200"} 1/)
    // An interrupted response contributes no completed-response duration.
    expect(metrics).not.toMatch(
      /mtogo_http_request_duration_seconds_count\{[^}]*\} [1-9]/,
    )
  })

  describe("process collectors for the HTTP-serving process", () => {
    const sample = (metrics: string, name: string) => {
      const line = metrics.split("\n").find((l) => l.startsWith(`${name} `))
      return line === undefined ? undefined : Number(line.split(" ")[1])
    }
    // Synchronously occupy this process's thread: CPU and event-loop delay.
    const blockFor = (ms: number) => {
      const until = Date.now() + ms
      while (Date.now() < until);
    }

    it.each([
      {
        name: "process_resident_memory_bytes",
        type: "gauge",
        reason: "EP: resident memory in bytes",
      },
      {
        name: "nodejs_heap_size_used_bytes",
        type: "gauge",
        reason: "EP: heap used in bytes",
      },
      {
        name: "nodejs_heap_size_total_bytes",
        type: "gauge",
        reason: "EP: heap total in bytes",
      },
      {
        name: "process_cpu_seconds_total",
        type: "counter",
        reason: "EP: CPU time as a counter, so a rate is cores used",
      },
      {
        name: "nodejs_eventloop_lag_p50_seconds",
        type: "gauge",
        reason: "EP: typical event-loop delay in seconds",
      },
      {
        name: "nodejs_eventloop_lag_p99_seconds",
        type: "gauge",
        reason: "EP: tail event-loop delay in seconds",
      },
      {
        name: "nodejs_eventloop_lag_max_seconds",
        type: "gauge",
        reason: "EP: worst event-loop delay in seconds",
      },
    ])(
      "$reason: exports $name as an unlabelled $type",
      async ({ name, type }) => {
        const metrics = await scrape()
        expect(metrics).toContain(`# TYPE ${name} ${type}\n`)
        expect(sample(metrics, name)).toBeGreaterThanOrEqual(0)
      },
    )

    it("reports resident and heap memory as plausible byte counts", async () => {
      const metrics = await scrape()
      const resident = sample(metrics, "process_resident_memory_bytes")!
      const heapUsed = sample(metrics, "nodejs_heap_size_used_bytes")!
      const heapTotal = sample(metrics, "nodejs_heap_size_total_bytes")!
      // A running Node process holds at least a megabyte; bytes, not MB.
      expect(heapUsed).toBeGreaterThan(1024 * 1024)
      expect(heapUsed).toBeLessThanOrEqual(heapTotal)
      expect(heapTotal).toBeLessThan(resident)
    })

    it("counts CPU seconds the process consumes between scrapes", async () => {
      const before = sample(await scrape(), "process_cpu_seconds_total")!
      // Burn CPU time, not wall time: a shared CI runner can deschedule the
      // process, so a wall-clock spin may consume far less than it lasts.
      const start = process.cpuUsage()
      let burnt = 0
      while (burnt < 300_000) {
        const used = process.cpuUsage(start)
        burnt = used.user + used.system
      }
      const after = sample(await scrape(), "process_cpu_seconds_total")!
      // Seconds of CPU time: at least 300 ms of work is 0.3 or more, never 300.
      expect(after - before).toBeGreaterThanOrEqual(0.3)
      expect(after - before).toBeLessThan(5)
    })

    it("shows a blocked event loop as delay in seconds since the last scrape", async () => {
      await scrape()
      // After a reset, Node's delay monitor needs one 10 ms sample to resume.
      await new Promise((resolve) => setTimeout(resolve, 50))
      blockFor(250)
      const blocked = await scrape()
      const max = sample(blocked, "nodejs_eventloop_lag_max_seconds")
      expect(max).toBeGreaterThanOrEqual(0.2)
      expect(max).toBeLessThan(5)
      // Each scrape resets the window, so the block is not reported twice.
      const next = await scrape()
      expect(sample(next, "nodejs_eventloop_lag_max_seconds")).toBeLessThan(0.2)
    })
  })

  it("releases its listener and subscription on repeated disposal", async () => {
    await scrape()
    stop()
    stop()
    stop = startRequestMetrics({ host: "127.0.0.1", port, apiPort, warn })
    await fetch(`http://127.0.0.1:${apiPort}/store/products`)
    expect(await scrape()).toContain('status="200"} 1')
    expect(warn).not.toHaveBeenCalled()
  })

  it("keeps application requests usable when the exporter cannot bind", async () => {
    await scrape()
    const failed = startRequestMetrics({
      host: "127.0.0.1",
      port,
      apiPort,
      warn,
    })
    await new Promise((resolve) => setImmediate(resolve))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(
      (await fetch(`http://127.0.0.1:${apiPort}/store/products`)).status,
    ).toBe(200)
    expect(await scrape()).toContain('status="200"} 1')
    failed()
  })
})

describe("journey routes", () => {
  // Medusa's own store routes; every other journey route is MTOGO's file.
  const MEDUSA_ROUTES = new Set([
    "/store/carts",
    "/store/carts/:id",
    "/store/carts/:id/line-items",
    "/store/carts/:id/line-items/:line_id",
    "/store/carts/:id/customer",
    "/store/payment-collections",
    "/store/payment-collections/:id/payment-sessions",
  ])

  it.each(JOURNEY_ROUTES.filter(({ route }) => !MEDUSA_ROUTES.has(route)))(
    "$method $route is a registered MTOGO route",
    ({ route }) => {
      const folder = route.replace(/:(\w+)/g, "[$1]")
      expect(existsSync(join(__dirname, "../../api", folder, "route.ts"))).toBe(
        true,
      )
    },
  )
})
