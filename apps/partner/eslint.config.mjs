import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"
import { cognitiveComplexity } from "../../eslint.complexity.mjs"

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Tailwind and PostCSS load CommonJS configuration.
    files: ["*.config.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Data functions, route handlers and helpers; not components (.tsx) yet.
    ...cognitiveComplexity,
    files: ["src/**/*.ts"],
    ignores: ["**/__tests__/**"],
  },
  globalIgnores([
    "playwright-report/**",
    "test-results/**",
    ".next/**",
    "next-env.d.ts",
  ]),
])
