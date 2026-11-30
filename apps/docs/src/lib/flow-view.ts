import generatedMetrics from "../generated/flow-metrics.json"
import {
  cycleTimeAverages,
  cycleTimeByWeek,
  formatElapsedMinutes,
  roundDays,
  type FlowMetrics,
} from "../../scripts/flow-metrics.ts"

export const metrics = generatedMetrics as FlowMetrics
/** Completed work items by closing week, newest first (#287). */
export const cycleWeeks = cycleTimeByWeek(
  metrics.cycleTime,
  metrics.cycleTimeWeeks,
)
/** Each closing week's averages, oldest first, and all weeks together (#287). */
export const cycleWeekAverages = [...cycleWeeks]
  .reverse()
  .map(({ week, items }) => ({ week, ...cycleTimeAverages(items) }))
export const cycleTimeOverall = cycleTimeAverages(metrics.cycleTime)
export const elapsed = (minutes: number | null) =>
  minutes === null ? "Not available" : formatElapsedMinutes(minutes)
export const project = "https://github.com/users/DannyShayH/projects/2"
export const flowUrl = (path = "") =>
  `${import.meta.env.BASE_URL.replace(/\/$/, "")}/flow-metrics/${path}`
const timeZone = "Europe/Copenhagen"
export const observed = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  dateStyle: "medium",
  timeStyle: "short",
}).format(new Date(metrics.observedAt))
export const moment = (instant: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(instant))
export const historyStatuses = [
  ...new Set(
    metrics.cumulativeFlow.flatMap(({ counts }) => Object.keys(counts)),
  ),
]
const day = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
})
export const range = (start: string, end: string) =>
  `${day.format(new Date(start))} to ${day.format(new Date(end))}`
export const columns = [
  {
    id: "in-progress",
    label: "In Progress",
    kind: "wip",
    data: metrics.inProgress,
  },
  {
    id: "delivery-initiated",
    label: "Delivery Initiated",
    kind: "wip",
    data: metrics.deliveryInitiated,
  },
  { id: "ready", label: "Ready", kind: "queue", data: metrics.ready },
] as const
export const isSample = metrics.source === "sample"
export const scope = isSample ? "this sample" : "Project #2"
export const percent = (part: number, whole: number) =>
  Math.min(100, (part / whole) * 100)
export const days = (value: number) =>
  value === 0 ? "< 1 day" : `${value} ${value === 1 ? "day" : "days"}`
/** Like `days`: an average that rounds to zero is "< 1 day", not "0 days". */
export const average = (value: number) =>
  roundDays(value) === 0
    ? "< 1 day"
    : `${roundDays(value)} ${value === 1 ? "day" : "days"}`
export { LIMITS } from "../../scripts/flow-metrics.ts"
