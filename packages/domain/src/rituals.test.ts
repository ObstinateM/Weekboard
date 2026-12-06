import { describe, expect, it } from "vitest"
import { dailyOf, dailyText, daysStuckIn, retroPeriod, retroSummary, stuckEvents, stuckFor, stuckSpans } from "./index"
import type { TaskEventKind, TaskStatus } from "./model"

interface T {
  id: string
  title: string
  status: TaskStatus
  area: "personal" | "work"
  day: string | null
  doneOn: string | null
  people: Array<string>
  deps: Array<string>
  archivedAt: string | null
}

let n = 0
const task = (over: Partial<T>): T => ({
  id: `t${++n}`,
  title: `Task ${n}`,
  status: "todo",
  area: "work",
  day: null,
  doneOn: null,
  people: [],
  deps: [],
  archivedAt: null,
  ...over
})

let clock = 0
const ev = (taskId: string, kind: TaskEventKind, day: string) => ({ taskId, kind, day, at: `2026-01-01T00:00:${String(++clock).padStart(2, "0")}Z` })

// Monday 7 December 2026.
const monday = "2026-12-07"

describe("status events", () => {
  it("logs entering blocked or waiting, switching between them, and leaving both", () => {
    expect(stuckEvents(null, "waiting")).toEqual(["waiting"])
    expect(stuckEvents("todo", "blocked")).toEqual(["blocked"])
    expect(stuckEvents("blocked", "waiting")).toEqual(["waiting"])
    expect(stuckEvents("waiting", "done")).toEqual(["freed"])
    expect(stuckEvents("todo", "doing")).toEqual([])
    expect(stuckEvents("blocked", "blocked")).toEqual([])
  })

  it("turns events into stretches spent blocked or waiting", () => {
    const events = [
      ev("a", "blocked", "2026-12-01"),
      ev("a", "waiting", "2026-12-02"),
      ev("a", "freed", "2026-12-03"),
      ev("a", "waiting", "2026-12-04"),
      ev("a", "done", "2026-12-06"),
      ev("a", "reopened", "2026-12-06"),
      ev("a", "blocked", "2026-12-07")
    ]
    const spans = stuckSpans(events)
    expect(spans).toEqual([
      { from: "2026-12-01", to: "2026-12-03" },
      { from: "2026-12-04", to: "2026-12-06" },
      { from: "2026-12-07", to: null }
    ])
    expect(daysStuckIn(spans, "2026-12-01", "2026-12-10", "2026-12-09")).toBe(2 + 2 + 2)
    expect(daysStuckIn(spans, "2026-12-02", "2026-12-05", "2026-12-09")).toBe(1 + 1)
  })

  it("says for how long, when it is known", () => {
    expect(stuckFor(null, monday)).toBeNull()
    expect(stuckFor(monday, monday)).toBe("since today")
    expect(stuckFor("2026-12-06", monday)).toBe("for 1 day")
    expect(stuckFor("2026-12-03", monday)).toBe("for 4 days")
  })
})

describe("daily", () => {
  it("reaches back to the last day with finished work, over the weekend", () => {
    const old = task({ status: "done", doneOn: "2026-12-02" })
    const friday = task({ status: "done", doneOn: "2026-12-04" })
    const morning = task({ status: "done", doneOn: monday })
    const d = dailyOf([old, morning, friday], [], monday)
    expect(d.since).toBe("2026-12-04")
    expect(d.done.map((t) => t.id)).toEqual([friday.id, morning.id])
  })

  it("has no start when nothing was ever finished before today", () => {
    const morning = task({ status: "done", doneOn: monday })
    const d = dailyOf([morning], [], monday)
    expect(d.since).toBeNull()
    expect(d.done).toEqual([morning])
  })

  it("lists started work first, then what is planned for today or carried into it", () => {
    const todo = task({ day: monday })
    const late = task({ day: "2026-12-03" })
    const later = task({ day: "2026-12-08" })
    const inbox = task({})
    const doing = task({ status: "doing", day: "2026-12-09" })
    expect(dailyOf([todo, late, later, inbox, doing], [], monday).planned.map((t) => t.id)).toEqual([doing.id, todo.id, late.id])
  })

  it("keeps blocked or waiting work that is due, with when it got stuck", () => {
    const waiting = task({ status: "waiting", day: monday, people: ["@sam"] })
    const blockedInbox = task({ status: "blocked" })
    const notYet = task({ status: "blocked", day: "2026-12-10" })
    const untracked = task({ status: "waiting", day: monday })
    const events = [ev(waiting.id, "blocked", "2026-12-02"), ev(waiting.id, "waiting", "2026-12-03"), ev(blockedInbox.id, "blocked", monday)]
    expect(dailyOf([waiting, blockedInbox, notYet, untracked], events, monday).stuck.map((s) => [s.task.id, s.since])).toEqual([
      [waiting.id, "2026-12-02"],
      [blockedInbox.id, monday],
      [untracked.id, null]
    ])
  })

  it("only ever shows work", () => {
    const personal = [task({ area: "personal", status: "done", doneOn: monday }), task({ area: "personal", day: monday }), task({ area: "personal", status: "waiting" })]
    const archived = task({ status: "doing", archivedAt: "2026-12-06T10:00:00Z" })
    const d = dailyOf([...personal, archived], [], monday)
    expect([d.done, d.planned, d.stuck]).toEqual([[], [], []])
  })

  it("reads as plain text", () => {
    const dep = task({ title: "Get the API key", status: "waiting", day: monday, people: ["@julien"] })
    const tasks = [
      task({ title: "Ship the export", status: "done", doneOn: "2026-12-04" }),
      task({ title: "Answer the audit", status: "done", doneOn: monday }),
      task({ title: "Migrate the batch", status: "doing", day: monday }),
      task({ title: "Write the runbook", day: monday }),
      dep,
      task({ title: "Switch checkout", status: "blocked", day: monday, deps: [dep.id] })
    ]
    const d = dailyOf(tasks, [ev(dep.id, "waiting", "2026-12-04")], monday)
    expect(dailyText(d, (id) => tasks.find((t) => t.id === id)?.title)).toBe(
      [
        "Done since fri 04 dec",
        "- Ship the export",
        "- Answer the audit (this morning)",
        "",
        "Today",
        "- Migrate the batch (in progress)",
        "- Write the runbook",
        "",
        "Blocked or waiting",
        "- Get the API key: waiting on @julien, for 3 days",
        "- Switch checkout: blocked by \"Get the API key\""
      ].join("\n")
    )
    expect(dailyText(dailyOf([], [], monday), () => undefined)).toBe("Done\n- nothing\n\nToday\n- nothing planned\n\nBlocked or waiting\n- nothing")
  })
})

describe("retro", () => {
  it("covers the day after the previous retro up to its own date", () => {
    expect(retroPeriod(monday, "2026-11-23")).toEqual({ from: "2026-11-24", to: monday })
    expect(retroPeriod(monday, null)).toEqual({ from: "2026-11-24", to: monday })
    expect(retroPeriod(monday, monday)).toEqual({ from: monday, to: monday })
  })

  it("sums up what got stuck, slipped, was dropped or done in the period", () => {
    const from = "2026-11-24"
    const blocked = task({ status: "doing" })
    const stillWaiting = task({ status: "waiting" })
    const untracked = task({ status: "blocked" })
    const before = task({ status: "doing" })
    const slipped = task({ day: monday })
    const slippedOnce = task({ day: monday })
    const dropped = task({ status: "dropped", day: "2026-12-01" })
    const droppedEarlier = task({ status: "dropped", day: "2026-11-10" })
    const done = task({ status: "done", doneOn: "2026-12-02" })
    const doneEarlier = task({ status: "done", doneOn: "2026-11-20" })
    const personal = task({ area: "personal", status: "dropped", day: "2026-12-01" })
    const events = [
      ev(blocked.id, "blocked", "2026-11-25"),
      ev(blocked.id, "freed", "2026-11-29"),
      ev(stillWaiting.id, "waiting", "2026-12-05"),
      ev(before.id, "blocked", "2026-11-10"),
      ev(before.id, "freed", "2026-11-12"),
      ev(slipped.id, "slipped", "2026-11-30"),
      ev(slipped.id, "slipped", "2026-12-03"),
      ev(slippedOnce.id, "slipped", "2026-11-20"),
      ev(slippedOnce.id, "slipped", "2026-12-03"),
      ev(dropped.id, "dropped", "2026-12-01"),
      ev(droppedEarlier.id, "dropped", "2026-11-10")
    ]
    const all = [blocked, stillWaiting, untracked, before, slipped, slippedOnce, dropped, droppedEarlier, done, doneEarlier, personal]
    const s = retroSummary(all, events, from, monday, monday)
    expect(s.stuck.map((x) => [x.task.id, x.days])).toEqual([
      [blocked.id, 4],
      [stillWaiting.id, 2],
      [untracked.id, null]
    ])
    expect(s.slipped.map((x) => [x.task.id, x.times])).toEqual([[slipped.id, 2]])
    expect(s.dropped.map((t) => t.id)).toEqual([dropped.id])
    expect(s.done).toBe(1)
  })
})
