import sonarjs from "eslint-plugin-sonarjs"

/**
 * The cognitive complexity limit for code outside the backend (#337): the
 * storefront's and partner app's `.ts` files and the shared packages. 15 is
 * SonarSource's default, which the backend gets from SonarJS's recommended
 * rules.
 */
export const cognitiveComplexity = {
  plugins: { sonarjs },
  rules: { "sonarjs/cognitive-complexity": ["error", 15] },
}
