import type { FlagSettings } from "@medusajs/framework/feature-flags"

const ArrivalEstimateFeatureFlag: FlagSettings = {
  key: "arrival_estimate",
  env_key: "MTOGO_FF_ARRIVAL_ESTIMATE",
  default_val: false,
  description: "Arrival estimates on the Customer's Order tracking (#56)",
}
export default ArrivalEstimateFeatureFlag
