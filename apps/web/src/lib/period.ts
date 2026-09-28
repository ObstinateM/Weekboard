import { DayKey, diffDays, MAX_HISTORY_DAYS, type Period, periodFor, PERIOD_UNITS, type PeriodUnit, rangePeriod } from "@weekboard/domain"
import { Schema } from "effect"

const isDay = Schema.is(DayKey)

// /history?unit=month&from=2026-09-01&to=2026-09-30, falling back to the current month.
export const periodFromSearch = (search: string, today: string): Period => {
  const q = new URLSearchParams(search)
  const unit = q.get("unit") as PeriodUnit | null
  const from = q.get("from") ?? ""
  const to = q.get("to") ?? from
  if (!unit || !PERIOD_UNITS.includes(unit) || !isDay(from) || !isDay(to)) return periodFor("month", today)
  if (unit === "range") {
    const p = rangePeriod(from, to)
    return diffDays(p.from, p.to) < MAX_HISTORY_DAYS ? p : periodFor("month", today)
  }
  return periodFor(unit, from)
}

export const historyHref = (p: Period) => `/history?${new URLSearchParams({ unit: p.unit, from: p.from, ...(p.from === p.to ? {} : { to: p.to }) })}`
