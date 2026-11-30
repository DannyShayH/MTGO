import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { createElement, Fragment, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { build } from "esbuild"

/**
 * Helpers for the skeleton component specs (#287): bundle a skeleton module
 * with a plain-HTML stand-in for @medusajs/ui, render it, and check what a
 * screen reader gets from it.
 */

const require = createRequire(import.meta.url)
const modules = new URL("..", import.meta.url).pathname.replace(
  /\/common\/$/,
  "",
)

/** Bundles a module under `src/modules`, given its path from there. */
export async function loadSkeletonModule<T>(path: string): Promise<T> {
  const bundle = await build({
    entryPoints: [`${modules}/${path}`],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
    jsx: "automatic",
    external: ["react", "react/jsx-runtime"],
    alias: { "@modules": modules },
    plugins: [
      {
        name: "ui",
        setup(build) {
          build.onResolve({ filter: /^@medusajs\/ui$/ }, () => ({
            path: "ui",
            namespace: "test",
          }))
          build.onLoad({ filter: /.*/, namespace: "test" }, () => ({
            contents: [
              "import React from 'react'",
              "const div = (props) => React.createElement('div', { className: props.className, style: props.style }, props.children)",
              "export const Skeleton = div",
              "export const Container = div",
              "export const clx = (...names) => names.filter(Boolean).join(' ')",
            ].join("\n"),
            loader: "js",
          }))
        },
      },
    ],
  })
  const compiled = { exports: {} as T }
  new Function("module", "exports", "require", bundle.outputFiles[0].text)(
    compiled,
    compiled.exports,
    require,
  )
  return compiled.exports
}

export const markup = (node: ReactNode) =>
  renderToStaticMarkup(createElement(Fragment, null, node))

const count = (html: string, text: string) => html.split(text).length - 1

/**
 * One busy status line with the label, and everything after it hidden from
 * screen readers.
 */
export function assertOnlyTheStatusIsRead(html: string, label: string) {
  assert.equal(count(html, 'role="status"'), 1)
  assert.match(html, /role="status" aria-busy="true"/)
  assert.match(html, new RegExp(`<span class="sr-only">${label}</span>`))
  const afterLabel = html.split(`${label}</span>`)[1]
  assert.match(afterLabel, /^<div aria-hidden="true"/)
}
