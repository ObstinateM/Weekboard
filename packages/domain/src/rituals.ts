import { addDays, diffDays, shortDay } from "./days"
import type { DayKey, TaskEventKind, TaskStatus } from "./model"

// The daily stand-up and the sprint retro, computed from tasks and their event log. Both only ever look at work.

export const isStuck = (s: TaskStatus) => s === "blocked" || s === "waiting"

/** The events a status change leaves: entering blocked or waiting (or switching between them), or leaving both. */
export const stuckEvents = (from: TaskStatus | null, to: TaskStatus): ReadonlyArray<"blocked" | "waiting" | "freed"> => {
  if (from === to) return []
  if (to === "blocked" || to === "waiting") return [to]
  return from !== null && isStuck(from) ? ["freed"] : []
}

interface EventLike {
  readonly taskId: string
  readonly kind: TaskEventKind
  readonly day: DayKey
  readonly at: string
}

export interface StuckSpan {
  readonly from: DayKey
  /** null: still blocked or waiting. */
  readonly to: DayKey | null
}

/** The stretches one task spent blocked or waiting, from its events in the order they were recorded. */
export const stuckSpans = (events: ReadonlyArray<EventLike>): Array<StuckSpan> => {
  const spans: Array<StuckSpan> = []
  let open: DayKey | null = null
  for (const e of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (e.kind === "blocked" || e.kind === "waiting") open ??= e.day
    else if (open !== null && (e.kind === "freed" || e.kind === "done" || e.kind === "dropped")) {
      spans.push({ from: open, to: e.day })
      open = null
    }
  }
  if (open !== null) spans.push({ from: open, to: null })
  return spans
}

/** Whole days of the spans that fall between from and to, an open span running until today. */
export const daysStuckIn = (spans: ReadonlyArray<StuckSpan>, from: DayKey, to: DayKey, today: DayKey): number =>
  spans.reduce((sum, s) => {
    const start = s.from > from ? s.from : from
    const end = (s.to ?? today) < to ? (s.to ?? today) : to
    return sum + Math.max(0, diffDays(start, end))
  }, 0)

interface TaskLike {
  readonly id: string
  readonly title: string
  readonly status: TaskStatus
  readonly area: "personal" | "work"
  readonly day: DayKey | null
  readonly doneOn: DayKey | null
  readonly people: ReadonlyArray<string>
  readonly deps: ReadonlyArray<string>
  readonly archivedAt: string | null
}

const byTask = <E extends EventLike>(events: ReadonlyArray<E>) => {
  const map = new Map<string, Array<E>>()
  for (const e of events) {
    const list = map.get(e.taskId)
    if (list) list.push(e)
    else map.set(e.taskId, [e])
  }
  return map
}

export interface DailyOf<T> {
  readonly day: DayKey
  readonly since: DayKey | null
  readonly done: ReadonlyArray<T>
  readonly planned: ReadonlyArray<T>
  readonly stuck: ReadonlyArray<{ readonly task: T; readonly since: DayKey | null }>
}

/**
 * Done: everything finished since the last day before today with finished work, so a monday reaches back to
 * friday and a return from holidays to the last day worked. Planned: in progress first, then what is planned
 * for today or carried into it. Stuck: blocked or waiting work that is due, with the day it got stuck.
 */
export const dailyOf = <T extends TaskLike>(tasks: ReadonlyArray<T>, events: ReadonlyArray<EventLike>, today: DayKey): DailyOf<T> => {
  const work = tasks.filter((t) => t.area === "work" && t.archivedAt === null)
  const earlier = work.flatMap((t) => (t.status === "done" && t.doneOn !== null && t.doneOn < today ? [t.doneOn] : []))
  const since = earlier.length > 0 ? earlier.reduce((a, b) => (a > b ? a : b)) : null
  const from = since ?? today
  const log = byTask(events)
  return {
    day: today,
    since,
    done: work.filter((t) => t.status === "done" && t.doneOn !== null && t.doneOn >= from && t.doneOn <= today).sort((a, b) => a.doneOn!.localeCompare(b.doneOn!)),
    planned: [
      ...work.filter((t) => t.status === "doing"),
      ...work.filter((t) => t.status === "todo" && t.day !== null && t.day <= today)
    ],
    stuck: work
      .filter((t) => isStuck(t.status) && (t.day === null || t.day <= today))
      .map((task) => ({ task, since: stuckSpans(log.get(task.id) ?? []).find((s) => s.to === null)?.from ?? null }))
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** How long a task has been stuck, in words: "since today", "for 3 days", or nothing when it is not known. */
export const stuckFor = (since: DayKey | null, today: DayKey): string | null => {
  if (since === null) return null
  const days = diffDays(since, today)
  return days <= 0 ? "since today" : `for ${plural(days, "day")}`
}

/** Who or what a stuck task waits on: its people, else the first open task it depends on. */
export const stuckOn = (task: TaskLike, titleOf: (id: string) => string | undefined): string => {
  if (task.people.length > 0) return task.people.join(" ")
  const dep = task.deps.map(titleOf).find((t) => t !== undefined)
  return dep === undefined ? "" : `"${dep}"`
}

/** "waiting on @julien, for 3 days", "blocked by \"Get the key\"": what holds a stuck task, and since when if known. */
export const stuckDetail = (task: TaskLike, since: DayKey | null, today: DayKey, titleOf: (id: string) => string | undefined): string => {
  const on = stuckOn(task, titleOf)
  const how = task.status === "waiting" ? `waiting${on ? ` on ${on}` : ""}` : `blocked${on ? ` by ${on}` : ""}`
  const long = stuckFor(since, today)
  return `${how}${long ? `, ${long}` : ""}`
}

/** The daily as plain text, ready to paste into a chat. */
export const dailyText = <T extends TaskLike>(d: DailyOf<T>, titleOf: (id: string) => string | undefined): string => {
  const list = <A>(items: ReadonlyArray<A>, empty: string, line: (a: A) => string) => (items.length > 0 ? items.map((a) => `- ${line(a)}`) : [`- ${empty}`])
  return [
    d.since ? `Done since ${shortDay(d.since)}` : "Done",
    ...list(d.done, "nothing", (t) => `${t.title}${t.doneOn === d.day ? " (this morning)" : ""}`),
    "",
    "Today",
    ...list(d.planned, "nothing planned", (t) => `${t.title}${t.status === "doing" ? " (in progress)" : ""}`),
    "",
    "Blocked or waiting",
    ...list(d.stuck, "nothing", ({ task, since }) => `${task.title}: ${stuckDetail(task, since, d.day, titleOf)}`)
  ].join("\n")
}

/** A retro covers the day after the previous retro up to its own date; the first one, the two weeks before it. */
export const retroPeriod = (date: DayKey, previous: DayKey | null): { readonly from: DayKey; readonly to: DayKey } => {
  const from = previous === null ? addDays(date, -13) : addDays(previous, 1)
  return { from: from > date ? date : from, to: date }
}

export interface RetroSummary<T> {
  readonly stuck: Array<{ readonly task: T; readonly days: number | null }>
  readonly slipped: Array<{ readonly task: T; readonly times: number }>
  readonly dropped: Array<T>
  readonly done: number
}

/**
 * What got stuck in a period: work that spent days blocked or waiting in it (or is stuck now, since before such
 * changes were recorded), work that slipped to a later day twice or more in it, and work dropped in it.
 */
export const retroSummary = <T extends TaskLike>(
  tasks: ReadonlyArray<T>,
  events: ReadonlyArray<EventLike>,
  from: DayKey,
  to: DayKey,
  today: DayKey
): RetroSummary<T> => {
  const work = tasks.filter((t) => t.area === "work" && t.archivedAt === null)
  const log = byTask(events)
  const within = (d: DayKey | null) => d !== null && d >= from && d <= to
  const stuck = work.flatMap((task): Array<{ readonly task: T; readonly days: number | null }> => {
    const spans = stuckSpans(log.get(task.id) ?? [])
    if (spans.length === 0) return isStuck(task.status) ? [{ task, days: null }] : []
    const overlaps = spans.some((s) => s.from <= to && (s.to ?? today) >= from)
    return overlaps ? [{ task, days: daysStuckIn(spans, from, to, today) }] : []
  })
  return {
    stuck: stuck.sort((a, b) => (b.days ?? -1) - (a.days ?? -1)),
    slipped: work
      .map((task) => ({ task, times: (log.get(task.id) ?? []).filter((e) => e.kind === "slipped" && within(e.day)).length }))
      .filter((s) => s.times >= 2)
      .sort((a, b) => b.times - a.times),
    dropped: work.filter((t) => {
      if (t.status !== "dropped") return false
      const at = (log.get(t.id) ?? []).filter((e) => e.kind === "dropped").at(-1)?.day ?? t.day
      return within(at)
    }),
    done: work.filter((t) => t.status === "done" && within(t.doneOn)).length
  }
}
