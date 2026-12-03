import type { FlagSettings } from "@medusajs/framework/feature-flags"

const ScheduledDeliveryFeatureFlag: FlagSettings = {
  key: "scheduled_delivery",
  env_key: "MTOGO_FF_SCHEDULED_DELIVERY",
  default_val: false,
  description: "Scheduled delivery (#300)",
}
export default ScheduledDeliveryFeatureFlag
