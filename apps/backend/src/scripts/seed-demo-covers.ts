/**
 * Demo covers (#278): a real food photo for every staging Restaurant, so the
 * homepage shows food instead of name tiles. Run from apps/backend against a
 * local, disposable or staging database:
 *
 *   npx medusa exec ./src/scripts/seed-demo-covers.ts
 *
 * On staging, in the current release's container:
 *
 *   sudo mtogo-deploy.sh compose run --rm demo-seed \
 *     npm exec --no -- medusa exec ./src/scripts/seed-demo-covers.js
 *
 * Restaurants are found by name (`src/lib/demo-world/covers.ts`) and given
 * their cover through the partner app's photo workflow, as one of their
 * authorized staff. A Restaurant without staff gets one, signing in with
 * DEMO_WORLD_PASSWORD as staff.<cover file name>@DEMO_WORLD_EMAIL_DOMAIN (the
 * staging demo-seed service has both); without them it is skipped. A
 * Restaurant that has a cover keeps it; set
 * DEMO_COVERS_REPLACE=1 to replace those too. The demo world seed runs the
 * same step without replacing.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  demoStaffLoginFromEnv,
  describeDemoCovers,
  seedDemoCovers,
} from "../lib/demo-world/covers"
import { syntheticSeedAllowed } from "../lib/synthetic-seed-allowed"

export default async function seedDemoCoversScript({ container }: ExecArgs) {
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
  const result = await seedDemoCovers(container, {
    replace: process.env.DEMO_COVERS_REPLACE === "1",
    staff: demoStaffLoginFromEnv(),
  })
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(describeDemoCovers(result))
}
