import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer, uniqueEmail } from "./harness"

let server: Running
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())

// Each test signs up its own user: the daily and the retro look at everything the user has.
const user = async (email = uniqueEmail()) => {
  const c = await Client.signup(server.url, email)
  return {
    c,
    email,
    task: (today: string, body: Record<string, unknown>) => c.json("POST", "/api/tasks", { today, ...body }),
    patch: (today: string, id: string, body: Record<string, unknown>) => c.json("PATCH", `/api/tasks/${id}`, { today, ...body }),
    note: (body: Record<string, unknown>) => c.json("POST", "/api/notes", { time: "14:00", ...body }),
    noteTasks: (id: string) => c.json("GET", `/api/notes/${id}/tasks`) as Promise<Array<any>>,
    events: async (id: string) => ((await c.json("GET", `/api/tasks/${id}/events`)) as Array<any>).map((e) => [e.kind, e.day]),
    point: (text: string, day: string) => c.json("POST", "/api/rituals/retro/points", { text, day })
  }
}

describe("blocked and waiting", () => {
  it("logs work entering, switching between and leaving blocked or waiting", async () => {
    const u = await user()
    const t = await u.task("2026-10-01", { title: "Stuck", status: "waiting" })
    await u.patch("2026-10-02", t.id, { status: "blocked" })
    await u.patch("2026-10-03", t.id, { title: "Renamed" })
    await u.patch("2026-10-04", t.id, { status: "doing" })
    expect(await u.events(t.id)).toEqual([["waiting", "2026-10-01"], ["blocked", "2026-10-02"], ["freed", "2026-10-04"]])
  })

  it("logs a dependency blocking a task and then freeing it", async () => {
    const u = await user()
    const first = await u.task("2026-10-01", { title: "First" })
    const second = await u.task("2026-10-01", { title: "Second", deps: [first.id] })
    expect(second.status).toBe("blocked")
    await u.patch("2026-10-03", first.id, { status: "done" })
    expect(await u.events(second.id)).toEqual([["blocked", "2026-10-01"], ["freed", "2026-10-03"]])
  })

  it("logs action lines whose status says blocked or waiting", async () => {
    const u = await user()
    const n = await u.note({ date: "2026-10-01", text: "> Ask ops for a slot @ops !waiting" })
    const [t] = await u.noteTasks(n.id)
    expect((await u.events(t.id)).map(([kind]) => kind)).toEqual(["waiting"])
    await u.c.json("PATCH", `/api/notes/${n.id}`, { text: "> Ask ops for a slot @ops !doing" })
    expect((await u.events(t.id)).map(([kind]) => kind)).toEqual(["waiting", "freed"])
  })
})

describe("retro notes", () => {
  it("are always work", async () => {
    const u = await user()
    const retro = await u.note({ kind: "retro", area: "personal", date: "2026-10-01" })
    expect(retro).toMatchObject({ kind: "retro", area: "work" })
    expect((await u.c.raw("PATCH", `/api/notes/${retro.id}`, { area: "personal" })).status).toBe(400)

    const meeting = await u.note({ area: "personal", date: "2026-10-01", text: "> Sort the photos" })
    expect(meeting.kind).toBe("meeting")
    expect(await u.c.json("PATCH", `/api/notes/${meeting.id}`, { kind: "retro" })).toMatchObject({ kind: "retro", area: "work" })
    expect((await u.noteTasks(meeting.id))[0].area).toBe("work")
  })
})

describe("retro points", () => {
  it("belong to their author, who can delete them", async () => {
    const u = await user()
    const p = await u.point("  Reviews wait too long ", "2026-10-05")
    expect(p).toMatchObject({ text: "Reviews wait too long", day: "2026-10-05" })
    expect((await u.c.raw("POST", "/api/rituals/retro/points", { text: "   ", day: "2026-10-05" })).status).toBe(400)

    const other = await user()
    expect(await other.c.json("GET", "/api/rituals/retro/points")).toEqual([])
    expect((await other.c.raw("DELETE", `/api/rituals/retro/points/${p.id}`)).status).toBe(404)

    expect((await u.c.raw("DELETE", `/api/rituals/retro/points/${p.id}`)).status).toBe(204)
    expect(await u.c.json("GET", "/api/rituals/retro/points")).toEqual([])
  })
})

// Friday 4 and Monday 7 December 2026.
const friday = "2026-12-04"
const monday = "2026-12-07"

describe("daily", () => {
  it("gives the stand-up update from the last day with finished work, work only", async () => {
    const u = await user()
    await u.task("2026-12-02", { title: "Shipped wednesday", status: "done" })
    await u.task(friday, { title: "Shipped friday", status: "done" })
    await u.task(monday, { title: "Shipped this morning", status: "done" })
    await u.task(monday, { title: "In progress", status: "doing", day: monday })
    await u.task(monday, { title: "Planned", day: monday })
    await u.task(monday, { title: "Planned at home", day: monday, area: "personal" })
    await u.task(monday, { title: "Next week", day: "2026-12-14" })
    await u.task("2026-12-03", { title: "Waiting on sam", status: "waiting", day: monday, people: ["@sam"] })

    const d = await u.c.json("GET", `/api/rituals/daily?today=${monday}`)
    expect(d.day).toBe(monday)
    expect(d.since).toBe(friday)
    expect(d.done.map((t: any) => t.title)).toEqual(["Shipped friday", "Shipped this morning"])
    expect(d.planned.map((t: any) => t.title)).toEqual(["In progress", "Planned"])
    expect(d.stuck.map((s: any) => [s.task.title, s.since])).toEqual([["Waiting on sam", "2026-12-03"]])
  })
})

describe("retro", () => {
  it("looks back from the day after the previous retro", async () => {
    const u = await user()
    const previous = await u.note({ title: "Sprint 47 retro", kind: "retro", date: "2026-11-23", text: "> Write the deploy checklist\n> Ask ops for a slot" })
    const [checklist] = await u.noteTasks(previous.id)
    await u.patch("2026-11-27", checklist.id, { status: "done" })
    const current = await u.note({ title: "Sprint 48 retro", kind: "retro", date: monday })

    await u.point("Noted before the period", "2026-11-23")
    await u.point("The preprod slot was taken", "2026-11-30")
    const deploy = await u.task("2026-11-25", { title: "Deploy to preprod", status: "blocked", day: "2026-11-25" })
    await u.patch("2026-11-29", deploy.id, { status: "doing" })
    const spike = await u.task("2026-11-26", { title: "GraphQL spike", day: "2026-11-26" })
    await u.patch("2026-11-27", spike.id, { status: "dropped" })
    const flags = await u.task("2026-11-25", { title: "Clean the flags", day: "2026-11-25" })
    await u.patch("2026-11-26", flags.id, { day: "2026-11-26" })
    await u.patch("2026-11-28", flags.id, { day: "2026-11-30" })
    await u.task("2026-12-01", { title: "Shipped in the sprint", status: "done" })
    await u.task("2026-12-01", { title: "Dropped at home", status: "dropped", area: "personal", day: "2026-12-01" })

    const prep = await u.c.json("GET", `/api/rituals/retro?today=${monday}&note=${current.id}`)
    expect(prep).toMatchObject({
      from: "2026-11-24",
      to: monday,
      note: { id: current.id, title: "Sprint 48 retro" },
      previous: { id: previous.id, date: "2026-11-23" },
      done: 2
    })
    expect(prep.previousActions.map((t: any) => [t.title, t.status])).toEqual([["Write the deploy checklist", "done"], ["Ask ops for a slot", "todo"]])
    expect(prep.points.map((p: any) => p.text)).toEqual(["The preprod slot was taken"])
    expect(prep.stuck.map((s: any) => [s.task.title, s.days])).toEqual([["Deploy to preprod", 4]])
    expect(prep.slipped.map((s: any) => [s.task.title, s.times])).toEqual([["Clean the flags", 2]])
    expect(prep.dropped.map((t: any) => t.title)).toEqual(["GraphQL spike"])

    // Without a note: the next retro from today on, then once it is past, the sprint in progress.
    expect((await u.c.json("GET", "/api/rituals/retro?today=2026-12-02")).note.id).toBe(current.id)
    expect(await u.c.json("GET", "/api/rituals/retro?today=2026-12-10")).toMatchObject({ from: "2026-12-08", to: "2026-12-10", note: null, previous: { id: current.id } })
  })

  it("shows a retro's prep to its owner only, and only for a retro", async () => {
    const u = await user()
    const other = await user()
    const retro = await u.note({ kind: "retro", date: monday })
    await u.c.json("POST", `/api/notes/${retro.id}/shares`, { email: other.email })
    expect((await other.c.raw("GET", `/api/rituals/retro?today=${monday}&note=${retro.id}`)).status).toBe(403)
    const meeting = await u.note({ date: monday })
    expect((await u.c.raw("GET", `/api/rituals/retro?today=${monday}&note=${meeting.id}`)).status).toBe(400)
    expect((await u.c.raw("GET", `/api/rituals/retro?today=${monday}&note=00000000-0000-0000-0000-000000000000`)).status).toBe(404)
  })
})
