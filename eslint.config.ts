import { defineConfig } from "eslint/config"
import medusa from "@medusajs/eslint-plugin"
import sonarjs from "eslint-plugin-sonarjs"
import tseslint from "typescript-eslint"
import { cognitiveComplexity } from "./eslint.complexity.mjs"

export default defineConfig([
  ...medusa.configs.recommended,
  {
    basePath: `${import.meta.dirname}/apps/backend`,
    files: ["**/*.{ts,tsx}"],
    ignores: ["**/eslint.config.*"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: "./apps/backend/tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { sonarjs, "@typescript-eslint": tseslint.plugin },
    rules: {
      ...sonarjs.configs.recommended.rules,
      "@typescript-eslint/no-floating-promises": "error",
    },
  },
  // The root scripts, tests included, as SonarQube Cloud analyses them
  // (#325), so a script finding fails `npm run lint` before delivery.
  { ignores: ["!scripts/**/*.test.mjs"] },
  {
    files: ["scripts/**/*.mjs"],
    // Type information, which rules such as reduce-initial-value need.
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: "./scripts/tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { sonarjs },
    rules: sonarjs.configs.recommended.rules,
  },
  // The shared packages (#337): of SonarJS only complexity, as in the Next.js apps.
  {
    ...cognitiveComplexity,
    files: ["packages/**/*.{ts,tsx,cjs,mjs}"],
    ignores: ["**/__tests__/**"],
    languageOptions: { parser: tseslint.parser },
  },
])
