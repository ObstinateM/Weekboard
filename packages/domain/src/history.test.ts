import { describe, expect, it } from "vitest"
import { calendarWeeks, periodDays, periodFor, periodLabel, rangePeriod, shiftPeriod, summarize } from "./index"

const today = "2026-09-25"

describe("periods", () => {
  it("anchors weeks on monday and months on the first", () => {
    expect(periodFor("day", today)).toEqual({ unit: "day", from: today, to: today })
    expect(periodFor("week", "2026-09-27")).toEqual({ unit: "week", from: "2026-09-21", to: "2026-09-27" })
    expect(periodFor("month", today)).toEqual({ unit: "month", from: "2026-09-01", to: "2026-09-30" })
    expect(periodFor("month", "2028-02-10").to).toBe("2028-02-29")
  })

  it("steps a period back and forth by its own length", () => {
    expect(shiftPeriod(periodFor("day", today), -1).from).toBe("2026-09-24")
    expect(shiftPeriod(periodFor("week", today), 1)).toMatchObject({ from: "2026-09-28", to: "2026-10-04" })
    expect(shiftPeriod(periodFor("month", "2026-01-31"), 1)).toMatchObject({ from: "2026-02-01", to: "2026-02-28" })
    expect(shiftPeriod(periodFor("month", "2026-01-15"), -1)).toMatchObject({ from: "2025-12-01", to: "2025-12-31" })
    expect(shiftPeriod(rangePeriod("2026-09-10", "2026-09-01"), 1)).toEqual({ unit: "range", from: "2026-09-11", to: "2026-09-20" })
  })

  it("labels and lays out a period", () => {
    expect(periodLabel(periodFor("month", today))).toBe("sep 2026")
    expect(periodLabel(periodFor("week", today))).toBe("21 sep → 27 sep")
    expect(periodLabel(rangePeriod("2025-12-20", "2026-01-05"))).toBe("20 dec → 05 jan 2026")
    expect(periodDays(periodFor("week", today))).toHaveLength(7)
    const weeks = calendarWeeks(periodFor("month", today))
    expect(weeks).toHaveLength(5)
    expect(weeks[0]!.slice(0, 2)).toEqual([null, "2026-09-01"])
    expect(weeks[4]!.slice(2)).toEqual(["2026-09-30", null, null, null, null])
  })
})

describe("summarize", () => {
  let n = 0
  const t = (status: string, day: string | null, doneOn: string | null, tags: Array<string> = [], people: Array<string> = []) =>
    ({ id: `t${++n}`, status, day, doneOn, tags, people }) as unknown as Parameters<typeof summarize>[0][number]
  const ev = (taskId: string, kind: string, day: string, fromDay: string | null = null, at = day) =>
    ({ taskId, kind, day, fromDay, at }) as Parameters<typeof summarize>[1][number]

  it("files done work on the day it closed, the rest on its planned day", () => {
    const tasks = [
      t("done", "2026-09-25", "2026-09-22", ["#acme"], ["@sam"]),
      t("done", "2026-09-23", "2026-09-23", ["#acme", "#ops"]),
      t("done", "2026-08-30", "2026-08-30", ["#acme"]),
      t("dropped", "2026-09-22", null),
      t("todo", "2026-09-24", null),
      t("doing", "2026-09-26", null),
      t("todo", null, null)
    ]
    const s = summarize(tasks, [], [{ date: "2026-09-22" }, { date: "2026-10-01" }], periodFor("week", today), today)
    expect(s.days.get("2026-09-22")).toMatchObject({ done: [tasks[0]], dropped: [tasks[3]], notes: [{ date: "2026-09-22" }] })
    expect(s.days.get("2026-09-26")!.open).toEqual([tasks[5]])
    expect(s).toMatchObject({ done: 2, dropped: 1, leftOpen: 1, notes: 1, activeDays: 2, bestDay: { day: "2026-09-22", done: 1 } })
    expect(s.tags).toEqual([["#acme", 2], ["#ops", 1]])
    expect(s.people).toEqual([["@sam", 1]])
  })

  it("counts a slipped task as left open on each day it was planned for, once", () => {
    const carried = t("todo", today, null)
    const finished = t("done", today, today)
    const s = summarize(
      [carried, finished],
      [
        ev(carried.id, "slipped", "2026-09-23", "2026-09-22"),
        ev(carried.id, "slipped", "2026-09-24", "2026-09-23"),
        ev(carried.id, "slipped", "2026-09-24", "2026-09-23", "2026-09-24T10"),
        ev(finished.id, "slipped", "2026-09-24", "2026-09-23"),
        ev(finished.id, "slipped", "2026-09-10", "2026-09-09")
      ],
      [],
      periodFor("week", today),
      today
    )
    expect(s.days.get("2026-09-22")!.slipped).toEqual([carried])
    expect(s.days.get("2026-09-23")!.slipped).toEqual([carried, finished])
    expect(s.days.get(today)!.open).toEqual([carried])
    expect(s.leftOpen).toBe(2)
  })

  it("does not count a slip twice when the task went back to that day", () => {
    const back = t("todo", "2026-09-22", null)
    const s = summarize([back], [ev(back.id, "slipped", "2026-09-23", "2026-09-22")], [], periodFor("week", today), today)
    expect(s.days.get("2026-09-22")).toMatchObject({ open: [back], slipped: [] })
    expect(s.leftOpen).toBe(1)
  })

  it("does not count a day as left open once the task turns out to have been finished by then", () => {
    const forgotten = t("done", "2026-09-23", "2026-09-23")
    const s = summarize(
      [forgotten],
      [ev(forgotten.id, "slipped", "2026-09-23", "2026-09-22"), ev(forgotten.id, "slipped", "2026-09-24", "2026-09-23")],
      [],
      periodFor("week", today),
      today
    )
    expect(s.days.get("2026-09-22")!.slipped).toEqual([forgotten])
    expect(s.days.get("2026-09-23")).toMatchObject({ done: [forgotten], slipped: [] })
    expect(s.leftOpen).toBe(1)
  })

  it("files a drop on the day it happened, the latest one when dropped twice", () => {
    const dropped = t("dropped", "2026-09-10", null)
    const s = summarize(
      [dropped],
      [ev(dropped.id, "dropped", "2026-09-11"), ev(dropped.id, "reopened", "2026-09-15"), ev(dropped.id, "dropped", "2026-09-24")],
      [],
      periodFor("month", today),
      today
    )
    expect(s.days.get("2026-09-24")!.dropped).toEqual([dropped])
    expect(s.dropped).toBe(1)
  })

  it("has no best day when nothing got done", () => {
    expect(summarize([], [], [], periodFor("day", today), today)).toMatchObject({ done: 0, activeDays: 0, bestDay: null })
  })
})
