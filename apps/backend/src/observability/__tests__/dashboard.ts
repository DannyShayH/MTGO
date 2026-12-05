import { readFileSync } from "node:fs"
import { join } from "node:path"

export type ThresholdStep = { color: string; value: number | null }

/**
 * A panel of the request dashboard, in the shape the checks read: its
 * element in the v2 file, flattened, with the place its tab gives it.
 */
export type Panel = {
  id: number
  title: string
  type: string
  gridPos: { h: number; w: number; x: number; y: number }
  description?: string
  options?: {
    content?: string
    textMode?: string
    namePlacement?: string
    [option: string]: unknown
  }
  targets?: { expr: string; legendFormat?: string; instant?: boolean }[]
  links?: { title: string; url: string }[]
  transformations?: { id: string; options: unknown }[]
  fieldConfig?: {
    defaults: {
      unit?: string
      min?: number
      max?: number
      noValue?: string
      color?: { mode: string; fixedColor?: string }
      custom?: { spanNulls?: boolean; thresholdsStyle?: { mode: string } }
      thresholds?: { steps: ThresholdStep[] }
      mappings?: unknown[]
    }
  }
}

export type Tab = { title: string; panels: Panel[] }

export type Annotation = {
  name: string
  enable: boolean
  expr?: string
  datasource: { type: string; uid: string }
  [option: string]: unknown
}

type Dashboard = {
  refresh: string
  editable: boolean
  timezone: string
  links: { url: string; keepTime?: boolean }[]
  annotations: { list: Annotation[] }
  templating: {
    list: {
      type: string
      name: string
      query?: string
      options?: { value: string }[]
    }[]
  }
  /** Every panel, tab by tab, each in reading order. */
  panels: Panel[]
  tabs: Tab[]
}

/* The parts of the Grafana v2 schema (dashboard.grafana.app/v2beta1) read here. */
type V2Element = {
  kind: "Panel"
  spec: {
    id: number
    title: string
    description?: string
    links?: { title: string; url: string }[]
    data: {
      spec: {
        queries: {
          spec: { refId: string; query: { spec: Panel["targets"] & object } }
        }[]
        transformations: { spec: { id: string; options: unknown } }[]
      }
    }
    vizConfig: {
      group: string
      spec: { options?: Panel["options"]; fieldConfig?: Panel["fieldConfig"] }
    }
  }
}
type V2Item = {
  spec: {
    x: number
    y: number
    width: number
    height: number
    element: { name: string }
  }
}
type V2Dashboard = {
  apiVersion: string
  kind: string
  metadata: { name: string }
  spec: {
    editable: boolean
    links: Dashboard["links"]
    timeSettings: { timezone: string; autoRefresh: string }
    annotations: {
      spec: {
        name: string
        enable: boolean
        hide?: boolean
        iconColor: string
        builtIn?: boolean
        query: { group: string; datasource: { name: string } }
        legacyOptions?: Record<string, unknown>
      }
    }[]
    variables: { kind: string; spec: { name: string; query?: string } }[]
    elements: Record<string, V2Element>
    layout: {
      kind: string
      spec: {
        tabs: {
          spec: {
            title: string
            layout: { kind: string; spec: { items: V2Item[] } }
          }
        }[]
      }
    }
  }
}

/** The colour of a value that has no target, and of one that is Unavailable. */
export const NEUTRAL = "#B8BEC9"

const REQUEST_DASHBOARD = join(
  __dirname,
  "../../../../../deploy/monitoring/grafana/dashboards/backend-requests.json",
)

/** The request dashboard file as Grafana provisions it: schema v2. */
export function readRequestDashboardFile(): V2Dashboard {
  return JSON.parse(readFileSync(REQUEST_DASHBOARD, "utf8"))
}

const VARIABLE_TYPES: Record<string, string> = {
  TextVariable: "textbox",
  CustomVariable: "custom",
  QueryVariable: "query",
}

function toPanel(element: V2Element, item: V2Item): Panel {
  const { spec } = element
  return {
    id: spec.id,
    title: spec.title,
    type: spec.vizConfig.group,
    gridPos: {
      x: item.spec.x,
      y: item.spec.y,
      w: item.spec.width,
      h: item.spec.height,
    },
    description: spec.description,
    links: spec.links,
    options: spec.vizConfig.spec.options,
    fieldConfig: spec.vizConfig.spec.fieldConfig,
    transformations: spec.data.spec.transformations.map(({ spec: t }) => t),
    targets: spec.data.spec.queries.map(
      ({ spec: query }) =>
        query.query.spec as unknown as NonNullable<Panel["targets"]>[number],
    ),
  }
}

/** The provisioned request dashboard, its panels placed on their tabs. */
export function readRequestDashboard(): Dashboard {
  const file = readRequestDashboardFile()
  const { spec } = file
  if (spec.layout.kind !== "TabsLayout")
    throw new Error(`Expected tabs, found ${spec.layout.kind}`)
  const tabs = spec.layout.spec.tabs.map(({ spec: tab }) => {
    if (tab.layout.kind !== "GridLayout")
      throw new Error(`Tab ${tab.title}: expected a grid`)
    const items = [...tab.layout.spec.items].sort(
      (a, b) => a.spec.y - b.spec.y || a.spec.x - b.spec.x,
    )
    return {
      title: tab.title,
      panels: items.map((item) => {
        const element = spec.elements[item.spec.element.name]
        if (!element)
          throw new Error(`Tab ${tab.title}: no ${item.spec.element.name}`)
        return toPanel(element, item)
      }),
    }
  })
  return {
    refresh: spec.timeSettings.autoRefresh,
    editable: spec.editable,
    timezone: spec.timeSettings.timezone,
    links: spec.links,
    annotations: {
      list: spec.annotations.map(({ spec: annotation }) => ({
        name: annotation.name,
        enable: annotation.enable,
        ...(annotation.hide ? { hide: true } : {}),
        iconColor: annotation.iconColor,
        datasource: {
          type: annotation.query.group,
          uid: annotation.query.datasource.name,
        },
        ...annotation.legacyOptions,
      })),
    },
    templating: {
      list: spec.variables.map(({ kind, spec: variable }) => ({
        ...variable,
        type: VARIABLE_TYPES[kind] ?? kind,
      })),
    },
    panels: tabs.flatMap(({ panels }) => panels),
    tabs,
  }
}

/** The panels of one tab of the request dashboard. */
export function readTab(dashboard: Dashboard, title: string): Panel[] {
  const tab = dashboard.tabs.find((candidate) => candidate.title === title)
  if (!tab) throw new Error(`No ${title} tab`)
  return tab.panels
}

/** The colour Grafana gives a value: the last step it reaches, or the base step without a value. */
export function pickColor(steps: ThresholdStep[], value: number | null) {
  const reached = steps.filter(
    (step) => step.value === null || (value !== null && value >= step.value),
  )
  return reached[reached.length - 1].color
}
