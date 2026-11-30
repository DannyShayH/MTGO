/**
 * Demo cuisines (#279): the homepage cuisine chips' data for every staging
 * Restaurant. Run from apps/backend against a local, disposable or staging
 * database:
 *
 *   npx medusa exec ./src/scripts/seed-demo-cuisines.ts
 *
 * On staging, in the current release's container:
 *
 *   sudo mtogo-deploy.sh compose run --rm demo-seed \
 *     npm exec --no -- medusa exec ./src/scripts/seed-demo-cuisines.js
 *
 * Restaurants are found by name (`src/lib/demo-world/cuisines.ts`). One that
 * already has cuisines keeps them; set DEMO_CUISINES_REPLACE=1 to replace
 * those too. The demo world seed runs the same step without replacing.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  describeDemoCuisines,
  seedDemoCuisines,
} from "../lib/demo-world/cuisines"
import { syntheticSeedAllowed } from "../lib/synthetic-seed-allowed"

export default async function seedDemoCuisinesScript({ container }: ExecArgs) {
  const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
  if (
    !syntheticSeedAllowed(
      config.projectConfig.databaseUrl || "",
      process.env.NODE_ENV,
    )
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "synthetic_seed_database_required",
    )
  const result = await seedDemoCuisines(container, {
    replace: process.env.DEMO_CUISINES_REPLACE === "1",
  })
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(describeDemoCuisines(result))
}
