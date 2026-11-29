import { Module } from "@medusajs/framework/utils"
import AgentBonusModuleService from "./service"

export const AGENT_BONUS_MODULE = "agentBonus"
export default Module(AGENT_BONUS_MODULE, {
  service: AgentBonusModuleService,
})
