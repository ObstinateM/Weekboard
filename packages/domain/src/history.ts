import { addDays, diffDays, fromDayKey, MONTHS, shortDay, toDayKey, weekday } from "./days"
import type { TaskEventKind, TaskStatus } from "./model"

type DayKey = string

export const PERIOD_UNITS = ["day", "week", "month", "range"] as const
export type PeriodUnit = (typeof PERIOD_UNITS)[number]

export interface Period {
  readonly unit: PeriodUnit
  readonly from: DayKey
  readonly to: DayKey
}

// The longest span the history endpoint answers for, a year and a bit.
export const MAX_HISTORY_DAYS = 400

const monday = (k: DayKey) => addDays(k, -((weekday(k) + 6) % 7))
const firstOfMonth = (k: DayKey) => `${k.slice(0, 7)}-01`
const lastOfMonth = (k: DayKey) => {
  const d = fromDayKey(firstOfMonth(k))
  d.setMonth(d.getMonth() + 1, 0)
  return toDayKey(d)
}
const shiftMonth = (k: DayKey, n: number) => {
  const d = fromDayKey(firstOfMonth(k))
  d.setMonth(d.getMonth() + n)
  return toDayKey(d)
}

export const periodFor = (unit: Exclude<PeriodUnit, "range">, anchor: DayKey): Period => {
  if (unit === "day") return { unit, from: anchor, to: anchor }
  if (unit === "week") return { unit, from: monday(anchor), to: addDays(monday(anchor), 6) }
  return { unit, from: firstOfMonth(anchor), to: lastOfMonth(anchor) }
}

export const rangePeriod = (a: DayKey, b: DayKey): Period => (a <= b ? { unit: "range", from: a, to: b } : { unit: "range", from: b, to: a })

export const shiftPeriod = (p: Period, dir: 1 | -1): Period => {
  if (p.unit === "month") return periodFor("month", shiftMonth(p.from, dir))
  const span = diffDays(p.from, p.to) + 1
  return { unit: p.unit, from: addDays(p.from, span * dir), to: addDays(p.to, span * dir) }
}

export const periodDays = (p: Period): Array<DayKey> =>
  Array.from({ length: diffDays(p.from, p.to) + 1 }, (_, i) => addDays(p.from, i))

const monthYear = (k: DayKey) => `${MONTHS[fromDayKey(k).getMonth()]} ${k.slice(0, 4)}`

export const periodLabel = (p: Period): string => {
  if (p.unit === "day") return shortDay(p.from)
  if (p.unit === "month") return monthYear(p.from)
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4)
  const end = shortDay(p.to).slice(4)
  return `${shortDay(p.from).slice(4)} → ${end}${sameYear ? "" : ` ${p.to.slice(0, 4)}`}`
}

// Monday-first weeks covering the period, with null where a week reaches outside it.
export const calendarWeeks = (p: Period): Array<Array<DayKey | null>> => {
  const weeks: Array<Array<DayKey | null>> = []
  for (let start = monday(p.from); start <= p.to; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, i)
      return d >= p.from && d <= p.to ? d : null
    }))
  }
  return weeks
}

export interface HistoryTask {
  readonly id: string
  readonly status: TaskStatus
  readonly day: DayKey | null
  readonly doneOn: DayKey | null
  readonly tags: ReadonlyArray<string>
  readonly people: ReadonlyArray<string>
}

export interface HistoryEvent {
  readonly taskId: string
  readonly kind: TaskEventKind
  readonly day: DayKey
  readonly fromDay: DayKey | null
  readonly at: string
}

export interface HistoryNote {
  readonly date: DayKey
}

export interface DayRecord<T, N> {
  readonly done: Array<T>
  readonly dropped: Array<T>
  readonly open: Array<T>
  readonly slipped: Array<T>
  readonly notes: Array<N>
}

export interface PeriodSummary<T, N> {
  readonly days: Map<DayKey, DayRecord<T, N>>
  readonly done: number
  readonly dropped: number
  // Distinct tasks that were planned for a past day of the period and not done on it.
  readonly leftOpen: number
  readonly notes: number
  readonly activeDays: number
  readonly bestDay: { readonly day: DayKey; readonly done: number } | null
  readonly tags: ReadonlyArray<readonly [string, number]>
  readonly people: ReadonlyArray<readonly [string, number]>
}

const ranked = (counts: Map<string, number>) => [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

// Done and dropped tasks count on the day they were closed, open ones on the day they are planned for, and a
// task that slipped counts as left open on every past day it was planned for, short of the day it turns out
// to have been finished on. Tasks dropped before events were recorded fall back to their planned day.
export const summarize = <T extends HistoryTask, N extends HistoryNote>(
  tasks: ReadonlyArray<T>,
  events: ReadonlyArray<HistoryEvent>,
  notes: ReadonlyArray<N>,
  p: Period,
  today: DayKey
): PeriodSummary<T, N> => {
  const days = new Map<DayKey, DayRecord<T, N>>(periodDays(p).map((d) => [d, { done: [], dropped: [], open: [], slipped: [], notes: [] }]))
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const droppedOn = new Map<string, DayKey>()
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) if (e.kind === "dropped") droppedOn.set(e.taskId, e.day)
  const tags = new Map<string, number>()
  const people = new Map<string, number>()
  const leftOpen = new Set<T>()
  for (const t of tasks) {
    if (t.status === "done") {
      const rec = t.doneOn ? days.get(t.doneOn) : undefined
      if (!rec) continue
      rec.done.push(t)
      for (const tag of t.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1)
      for (const who of t.people) people.set(who, (people.get(who) ?? 0) + 1)
    } else if (t.status === "dropped") {
      const day = droppedOn.get(t.id) ?? t.day
      if (day) days.get(day)?.dropped.push(t)
    } else {
      const rec = t.day ? days.get(t.day) : undefined
      if (!rec) continue
      rec.open.push(t)
      if (t.day! < today) leftOpen.add(t)
    }
  }
  for (const e of events) {
    const task = e.kind === "slipped" && e.fromDay ? byId.get(e.taskId) : undefined
    const rec = task ? days.get(e.fromDay!) : undefined
    // Already counted as still open there when the move was undone.
    if (!rec || rec.slipped.includes(task!) || rec.open.includes(task!)) continue
    // Finished by that day after all, only ticked off later.
    if (task!.status === "done" && task!.doneOn && task!.doneOn <= e.fromDay!) continue
    rec.slipped.push(task!)
    leftOpen.add(task!)
  }
  for (const n of notes) days.get(n.date)?.notes.push(n)

  let done = 0
  let dropped = 0
  let noteCount = 0
  let activeDays = 0
  let bestDay: { day: DayKey; done: number } | null = null
  for (const [day, rec] of days) {
    done += rec.done.length
    dropped += rec.dropped.length
    noteCount += rec.notes.length
    if (rec.done.length > 0) activeDays++
    if (rec.done.length > (bestDay?.done ?? 0)) bestDay = { day, done: rec.done.length }
  }
  return { days, done, dropped, leftOpen: leftOpen.size, notes: noteCount, activeDays, bestDay, tags: ranked(tags), people: ranked(people) }
}
