import sonarjs from "eslint-plugin-sonarjs"

/**
 * The cognitive complexity limit for code outside the backend: the shared
 * packages (#337) and every file of the storefront and partner app (#338). 15
 * is SonarSource's default, which the backend gets from SonarJS's recommended
 * rules.
 */
export const cognitiveComplexity = {
  plugins: { sonarjs },
  rules: { "sonarjs/cognitive-complexity": ["error", 15] },
}
