/**
 * Demo dish photos (#278): a real photo for every dish and drink of
 * Restaurant Scarpetta, Mezze Vesterbro and Bistro Classen, so their menus
 * show food instead of name boxes. Run from apps/backend against a local,
 * disposable or staging database:
 *
 *   npx medusa exec ./src/scripts/seed-demo-dish-photos.ts
 *
 * On staging, in the current release's container:
 *
 *   sudo mtogo-deploy.sh compose run --rm demo-seed \
 *     npm exec --no -- medusa exec ./src/scripts/seed-demo-dish-photos.js
 *
 * Dishes are found by the demo world plan (`src/lib/demo-world/dishes.ts`)
 * and given their photo through the partner app's photo workflow, as one of
 * the Restaurant's authorized staff. A seed may add more than the daily 20
 * photos; every other check still applies. A dish that has a photo keeps it;
 * set DEMO_DISH_PHOTOS_REPLACE=1 to replace those too. The demo world seed
 * runs the same step without replacing.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  describeDemoDishPhotos,
  seedDemoDishPhotos,
} from "../lib/demo-world/dishes"
import { syntheticSeedAllowed } from "../lib/synthetic-seed-allowed"

export default async function seedDemoDishPhotosScript({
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
  const result = await seedDemoDishPhotos(container, {
    replace: process.env.DEMO_DISH_PHOTOS_REPLACE === "1",
  })
  container
    .resolve(ContainerRegistrationKeys.LOGGER)
    .info(describeDemoDishPhotos(result))
}
