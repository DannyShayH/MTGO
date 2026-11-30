/**
 * Demo descriptions (#284): the sentence under each staging Restaurant's name
 * on its menu. Run from apps/backend against a local, disposable or staging
 * database:
 *
 *   npx medusa exec ./src/scripts/seed-demo-descriptions.ts
 *
 * On staging, in the current release's container:
 *
 *   sudo mtogo-deploy.sh compose run --rm demo-seed \
 *     npm exec --no -- medusa exec ./src/scripts/seed-demo-descriptions.js
 *
 * Restaurants are found by name (`src/lib/demo-world/descriptions.ts`). One
 * that already has a description keeps it, so a rerun changes nothing and
 * staff edits survive; set DEMO_DESCRIPTIONS_REPLACE=1 to replace it. The
 * demo world seed runs the same step without replacing.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  describeDemoDescriptions,
  seedDemoDescriptions,
} from "../lib/demo-world/descriptions"
import { syntheticSeedAllowed } from "../lib/synthetic-seed-allowed"

export default async function seedDemoDescriptionsScript({
  container,
}: ExecArgs) {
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
  const result = await seedDemoDescriptions(container, {
    replace: process.env.DEMO_DESCRIPTIONS_REPLACE === "1",
  })
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(describeDemoDescriptions(result))
}
