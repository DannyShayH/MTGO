import type { FlagSettings } from "@medusajs/framework/feature-flags"

const OpeningHoursFeatureFlag: FlagSettings = {
  key: "opening_hours",
  env_key: "MTOGO_FF_OPENING_HOURS",
  default_val: false,
  description: "Restaurant opening hours (#55)",
}
export default OpeningHoursFeatureFlag
