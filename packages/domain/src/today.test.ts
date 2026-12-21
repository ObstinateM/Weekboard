import { describe, expect, it } from "vitest"
import { Task } from "./model"
import { planToday, type TodayPlan } from "./today"

const today = "2026-09-25"
const task = (id: string, p: Partial<typeof Task.Type> = {}) =>
  new Task({
    id,
    title: id,
    status: "todo",
    area: "work",
    day: null,
    tags: [],
    people: [],
    notes: "",
    deps: [],
    slip: 0,
    sourceNoteId: null,
    sourceNoteTitle: null,
    doneOn: null,
    archivedAt: null,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
    ...p
  })
const ids = (plan: TodayPlan) => Object.fromEntries(Object.entries(plan).map(([k, list]) => [k, list.map((t: Task) => t.id)]))

const tasks = [
  task("inbox"),
  task("today", { day: today }),
  task("slipped", { day: "2026-09-23", slip: 2 }),
  task("doing", { day: today, status: "doing" }),
  task("blocked", { day: today, status: "blocked" }),
  task("waiting", { day: today, status: "waiting" }),
  task("in seven days", { day: "2026-10-02" }),
  task("tomorrow", { day: "2026-09-26" }),
  task("in eight days", { day: "2026-10-03" }),
  task("done today", { day: today, status: "done", doneOn: today }),
  task("done early", { day: "2026-09-28", status: "done", doneOn: today }),
  task("done before", { day: "2026-09-24", status: "done", doneOn: "2026-09-24" }),
  task("dropped", { day: today, status: "dropped" })
]

const rest = {
  doing: ["doing"],
  parked: ["blocked", "waiting"],
  inbox: ["inbox"],
  week: ["tomorrow", "in seven days"],
  later: ["in eight days"],
  done: ["done today", "done early"]
}

describe("planToday", () => {
  it("counts unfinished work from earlier days as today's in auto mode, most slipped first", () => {
    expect(ids(planToday(tasks, today, "auto"))).toEqual({ ...rest, todo: ["slipped", "today"], leftover: [] })
  })

  it("sets it aside in tray mode", () => {
    expect(ids(planToday(tasks, today, "tray"))).toEqual({ ...rest, todo: ["today"], leftover: ["slipped"] })
  })
})
