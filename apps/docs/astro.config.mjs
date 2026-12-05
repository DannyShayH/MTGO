// @ts-check
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import mermaid from "astro-mermaid"
import starlightLinksValidator from "starlight-links-validator"
import { sidebar } from "./src/sidebar.ts"

// The ready flow passes the values from actions/configure-pages. Locally the
// defaults match the published site, so links behave the same everywhere.
const site = process.env.SITE_ORIGIN || "https://dannyshayh.github.io"
const base = process.env.BASE_PATH || "/MTGO"

// Also used by scripts/copy-root-docs.ts for links to repository files
export const repo = "https://github.com/DannyShayH/MTGO"

// https://astro.build/config
export default defineConfig({
  site,
  base,
  vite: {
    // The prerender bundle is written to dist/ and would resolve "cookie" from the
    // monorepo root, where the backend's Express hoists cookie 0.x. Astro needs 2.x,
    // so bundle Astro's own copy instead of depending on npm's hoisting.
    environments: { prerender: { resolve: { noExternal: ["cookie"] } } },
  },
  integrations: [
    // Renders ```mermaid code blocks in the browser and follows the theme
    mermaid({
      autoTheme: true,
      mermaidConfig: {
        fontFamily: "system-ui, sans-serif",
        themeVariables: { fontSize: "18px" },
        themeCSS: `
          .node.service rect, .node.queue rect { fill: var(--sl-color-bg-nav); stroke: var(--sl-color-gray-3); }
          .node.service .nodeLabel, .node.queue .nodeLabel { color: var(--sl-color-white); }
          .node.entry rect, .node.wip rect { fill: var(--sl-color-accent-low); stroke: var(--sl-color-accent-high); stroke-width: 2px; }
          .node.entry .nodeLabel, .node.wip .nodeLabel { color: var(--sl-color-accent-high); }
          .cluster rect { fill: var(--sl-color-bg); stroke: var(--sl-color-gray-3); }
          .cluster-label span { color: var(--sl-color-white); }
        `,
        flowchart: {
          look: "classic",
          curve: "linear",
          nodeSpacing: 36,
          rankSpacing: 48,
          padding: 20,
        },
      },
    }),
    starlight({
      title: "MTOGO Docs",
      customCss: [
        "./src/styles/docs.css",
        "./src/styles/docs-content.css",
        "./src/styles/flow-metrics.css",
      ],
      components: { Pagination: "./src/components/starlight/pagination.astro" },
      description:
        "Documentation, way of working and Kanban flow metrics for the MTOGO project.",
      social: [{ icon: "github", label: "GitHub", href: repo }],
      editLink: { baseUrl: `${repo}/edit/main/apps/docs/` },
      lastUpdated: true,
      // Fails the build on a dead internal link
      plugins: [starlightLinksValidator()],
      // Only Flow metrics and Releases open by default; the group holding the
      // current page always opens. Product and Quality are grouped by hand.
      sidebar,
    }),
  ],
})
