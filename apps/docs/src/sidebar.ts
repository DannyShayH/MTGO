import type { StarlightUserConfig } from "@astrojs/starlight/types"

type Sidebar = NonNullable<StarlightUserConfig["sidebar"]>

// Badges tell a Feature's pages apart within its group: the discovery
// decisions carry none, the specification, demo and timing pages do.
// The index pages' link rows (components/section-links.astro) use the same map.
export const badges = {
  Spec: { text: "Spec", variant: "note" },
  Demo: { text: "Demo", variant: "tip" },
  Timing: { text: "Timing", variant: "caution" },
} as const
const { Spec: spec, Demo: demo, Timing: timing } = badges

/**
 * The site navigation. Product and Quality list their pages by hand in
 * reading groups (sidebar.test.ts fails when a page is left out); the other
 * sections follow their folders. Pages keep their URLs, because issues, ADRs,
 * code comments and dashboards link to them.
 */
export const sidebar = [
  { label: "Start here", link: "/" },
  {
    label: "Product",
    collapsed: true,
    items: [
      { slug: "product", label: "Overview" },
      {
        label: "Foundations",
        collapsed: true,
        items: [
          { slug: "product/case", label: "MTOGO case" },
          { slug: "product/domain-model", label: "Domain model" },
          { slug: "product/mvp-and-roadmap", label: "MVP and roadmap" },
          {
            slug: "product/feature-backlog-proposal",
            label: "Feature backlog",
          },
          { slug: "product/design-brief", label: "Design brief" },
        ],
      },
      {
        label: "Customers",
        collapsed: true,
        items: [
          { slug: "product/customer-ordering", label: "Ordering journey" },
          { slug: "product/customer-accounts", label: "Accounts" },
          {
            slug: "product/customer-accounts-spec",
            label: "Accounts",
            badge: spec,
          },
          { slug: "product/customer-order-tracking", label: "Order tracking" },
          {
            slug: "product/customer-order-tracking-spec",
            label: "Order tracking",
            badge: spec,
          },
          {
            slug: "product/scheduled-orders-spec",
            label: "Scheduled Orders",
            badge: spec,
          },
          {
            slug: "product/arrival-estimates-spec",
            label: "Arrival estimates",
            badge: spec,
          },
          { slug: "product/customer-feedback", label: "Feedback and ratings" },
        ],
      },
      {
        label: "Restaurants",
        collapsed: true,
        items: [
          { slug: "product/restaurant-onboarding", label: "Onboarding" },
          {
            slug: "product/restaurant-menu-management",
            label: "Menu management",
          },
          { slug: "product/restaurant-opening-hours", label: "Opening hours" },
          {
            slug: "product/restaurant-opening-hours-spec",
            label: "Opening hours",
            badge: spec,
          },
          {
            slug: "product/restaurant-order-preparation",
            label: "Order acceptance and preparation",
          },
        ],
      },
      {
        label: "Fees and statements",
        collapsed: true,
        items: [
          {
            slug: "product/restaurant-statements",
            label: "Fees and statements",
          },
          {
            slug: "product/restaurant-statements-spec",
            label: "Fees and statements",
            badge: spec,
          },
          {
            slug: "product/restaurant-statement-closure",
            label: "Closed statements",
          },
          {
            slug: "product/restaurant-statement-history",
            label: "Incomplete history",
          },
          {
            slug: "product/restaurant-statement-recovery",
            label: "Interrupted processing",
          },
          {
            slug: "product/restaurant-statement-population",
            label: "Verification population",
            badge: timing,
          },
        ],
      },
      {
        label: "Delivery agents",
        collapsed: true,
        items: [
          { slug: "product/driver-delivery", label: "Delivery journey" },
          { slug: "product/agent-bonuses", label: "Agent bonuses" },
          {
            slug: "product/agent-bonuses-spec",
            label: "Agent bonuses",
            badge: spec,
          },
          {
            slug: "product/agent-bonuses-demo",
            label: "Agent bonuses",
            badge: demo,
          },
        ],
      },
      {
        label: "Operations",
        collapsed: true,
        items: [
          {
            slug: "product/operations-monitoring",
            label: "Operations monitoring",
          },
          {
            slug: "product/operations-monitoring-spec",
            label: "Operations monitoring",
            badge: spec,
          },
          {
            slug: "product/operations-performance",
            label: "Operations reads",
            badge: timing,
          },
          {
            slug: "product/operator-refunds",
            label: "Refunds and problem reports",
          },
        ],
      },
    ],
  },
  {
    label: "Architecture",
    collapsed: true,
    // Glossary, graph, decisions and modules are generated by scripts/copy-root-docs.ts
    items: [
      "architecture",
      "architecture/technology-stack",
      "architecture/glossary",
      "architecture/dependency-graph",
      {
        label: "Medusa recipe",
        collapsed: true,
        items: [
          {
            slug: "architecture/restaurant-recipe-review",
            label: "Recipe review",
          },
          {
            slug: "architecture/restaurant-recipe-gap-audit",
            label: "Gap audit",
          },
        ],
      },
      {
        label: "Decisions",
        collapsed: true,
        items: [{ autogenerate: { directory: "architecture/decisions" } }],
      },
      {
        label: "Modules",
        collapsed: true,
        items: [{ autogenerate: { directory: "architecture/modules" } }],
      },
    ],
  },
  {
    label: "Way of working",
    collapsed: true,
    items: [{ autogenerate: { directory: "way-of-working" } }],
  },
  {
    label: "Quality",
    collapsed: true,
    items: [
      { slug: "quality", label: "Overview" },
      {
        label: "Gates and acceptance",
        collapsed: true,
        items: [
          { slug: "quality/quality-gate", label: "Quality gate to main" },
          { slug: "quality/product-acceptance", label: "Product acceptance" },
          { slug: "quality/static-analysis", label: "Static analysis" },
          { slug: "quality/dependency-security", label: "Dependency security" },
        ],
      },
      {
        label: "Tests and builds",
        collapsed: true,
        items: [
          { slug: "quality/test-inventory", label: "Test inventory" },
          { slug: "quality/coverage", label: "Coverage threshold" },
          {
            slug: "quality/browser-verification",
            label: "Browser verification",
          },
          { slug: "quality/application-builds", label: "Application builds" },
        ],
      },
      {
        label: "Performance",
        collapsed: true,
        items: [
          {
            slug: "quality/earnings-performance",
            label: "Earnings",
            badge: timing,
          },
          {
            slug: "quality/agent-bonus-performance",
            label: "Agent bonuses",
            badge: timing,
          },
          {
            slug: "quality/list-query-guards",
            label: "Admin list query guards",
          },
        ],
      },
      {
        label: "Monitoring and logging",
        collapsed: true,
        items: [
          {
            slug: "quality/monitoring-requirements",
            label: "Requirements and their metrics",
          },
          {
            slug: "quality/staging-request-monitoring",
            label: "Staging request monitoring",
          },
          {
            slug: "quality/local-request-monitoring",
            label: "Local request monitoring",
          },
          {
            slug: "quality/approved-application-events",
            label: "Application events in Grafana",
          },
          { slug: "quality/logging", label: "Application logging" },
          {
            slug: "quality/logging-strategy",
            label: "Logging strategy research",
          },
          {
            slug: "quality/prometheus-monitoring-discovery",
            label: "Metrics and logs discovery",
          },
        ],
      },
      {
        label: "Environments",
        collapsed: true,
        items: [
          { slug: "quality/local-setup", label: "Local setup" },
          { slug: "quality/staging-deployment", label: "Staging deployment" },
          { slug: "quality/local-development", label: "Local troubleshooting" },
        ],
      },
    ],
  },
  {
    label: "Flow metrics",
    collapsed: false,
    items: [{ autogenerate: { directory: "flow-metrics" } }],
  },
  {
    label: "Flow reviews",
    collapsed: true,
    items: [{ autogenerate: { directory: "flow-reviews" } }],
  },
  {
    label: "Releases",
    collapsed: false,
    items: [{ autogenerate: { directory: "releases" } }],
  },
] satisfies Sidebar
