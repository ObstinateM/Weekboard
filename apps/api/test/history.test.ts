import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer } from "./harness"

let server: Running
let c: Client
beforeAll(async () => {
  server = await startServer()
  c = await Client.signup(server.url)
})
afterAll(() => server.stop())

const history = (from: string, to: string) =>
  c.json("GET", `/api/tasks/history?from=${from}&to=${to}`) as Promise<{ tasks: Array<any>; events: Array<any> }>
const titles = async (from: string, to: string) => (await history(from, to)).tasks.map((t) => t.title).sort()
const create = (today: string, body: Record<string, unknown>) => c.json("POST", "/api/tasks", { today, ...body })
const patch = (today: string, id: string, body: Record<string, unknown>) => c.json("PATCH", `/api/tasks/${id}`, { today, ...body })
const events = async (id: string) =>
  ((await c.json("GET", `/api/tasks/${id}/events`)) as Array<any>).map(({ kind, day, fromDay, toDay }) => ({ kind, day, fromDay, toDay }))

describe("history", () => {
  it("returns what was closed or planned in the range, however long ago", async () => {
    await c.json("POST", "/api/tasks", { today: "2026-03-10", title: "Shipped in march", status: "done" })
    await c.json("POST", "/api/tasks", { today: "2026-03-10", title: "Dropped in march", day: "2026-03-12", status: "dropped" })
    await c.json("POST", "/api/tasks", { today: "2026-03-10", title: "Planned in march", day: "2026-03-31" })
    await c.json("POST", "/api/tasks", { today: "2026-04-02", title: "Shipped in april", status: "done" })
    await c.json("POST", "/api/tasks", { today: "2026-03-10", title: "Inbox" })
    expect(await titles("2026-03-01", "2026-03-31")).toEqual(["Dropped in march", "Planned in march", "Shipped in march"])
    expect(await titles("2026-04-01", "2026-04-30")).toEqual(["Shipped in april"])
  })

  it("leaves out archived tasks and other people's", async () => {
    const gone = await c.json("POST", "/api/tasks", { today: "2026-05-05", title: "Archived", status: "done" })
    await c.raw("DELETE", `/api/tasks/${gone.id}`)
    const other = await Client.signup(server.url)
    await other.json("POST", "/api/tasks", { today: "2026-05-05", title: "Not mine", status: "done" })
    expect(await titles("2026-05-01", "2026-05-31")).toEqual([])
  })

  it("logs closing, dropping and reopening on the day they happen", async () => {
    const t = await create("2026-06-01", { title: "Logged", status: "done" })
    await patch("2026-06-02", t.id, { status: "todo" })
    await patch("2026-06-03", t.id, { status: "dropped" })
    await patch("2026-06-04", t.id, { status: "todo" })
    expect(await events(t.id)).toEqual([
      { kind: "done", day: "2026-06-01", fromDay: null, toDay: null },
      { kind: "reopened", day: "2026-06-02", fromDay: null, toDay: null },
      { kind: "dropped", day: "2026-06-03", fromDay: null, toDay: null },
      { kind: "reopened", day: "2026-06-04", fromDay: null, toDay: null }
    ])
  })

  it("logs a slip when unfinished work leaves a past day, by rollover or by hand", async () => {
    const rolled = await create("2026-07-01", { title: "Rolled over", day: "2026-07-01" })
    const moved = await create("2026-07-01", { title: "Moved by hand", day: "2026-07-01" })
    const late = await create("2026-07-01", { title: "Finished late", day: "2026-07-01" })
    const early = await create("2026-07-01", { title: "Pushed ahead", day: "2026-07-05" })
    await patch("2026-07-02", moved.id, { day: null })
    await patch("2026-07-02", late.id, { status: "done" })
    await patch("2026-07-02", early.id, { day: "2026-07-06" })
    await c.json("POST", "/api/tasks/rollover", { today: "2026-07-03" })
    expect(await events(rolled.id)).toEqual([{ kind: "slipped", day: "2026-07-03", fromDay: "2026-07-01", toDay: "2026-07-03" }])
    expect(await events(moved.id)).toEqual([{ kind: "slipped", day: "2026-07-02", fromDay: "2026-07-01", toDay: null }])
    expect(await events(late.id)).toEqual([
      { kind: "slipped", day: "2026-07-02", fromDay: "2026-07-01", toDay: "2026-07-02" },
      { kind: "done", day: "2026-07-02", fromDay: null, toDay: null }
    ])
    expect(await events(early.id)).toEqual([])

    const h = await history("2026-07-01", "2026-07-01")
    expect(h.tasks.map((t) => t.title).sort()).toEqual(["Finished late", "Moved by hand", "Rolled over"])
    expect(h.events.filter((e) => e.kind === "slipped")).toHaveLength(3)
  })

  it("logs a late tick with the day the work was finished, and puts the slip back when undone", async () => {
    const t = await create("2026-08-03", { title: "Forgot to tick", day: "2026-08-03" })
    await c.json("POST", "/api/tasks/rollover", { today: "2026-08-04" })
    await patch("2026-08-04", t.id, { status: "done", doneOn: "2026-08-03" })
    expect(await events(t.id)).toEqual([
      { kind: "slipped", day: "2026-08-04", fromDay: "2026-08-03", toDay: "2026-08-04" },
      { kind: "done", day: "2026-08-04", fromDay: null, toDay: "2026-08-03" }
    ])
    expect((await history("2026-08-03", "2026-08-03")).tasks).toMatchObject([{ title: "Forgot to tick", status: "done", doneOn: "2026-08-03", day: "2026-08-03" }])

    const undone = await patch("2026-08-04", t.id, { status: "todo", day: "2026-08-04" })
    expect(undone).toMatchObject({ status: "todo", day: "2026-08-04", doneOn: null, slip: 1 })
  })

  it("keeps a task's events to its owner", async () => {
    const t = await create("2026-07-01", { title: "Mine", status: "done" })
    const other = await Client.signup(server.url)
    expect((await other.raw("GET", `/api/tasks/${t.id}/events`)).status).toBe(404)
  })

  it("refuses backwards, oversized and malformed ranges", async () => {
    expect((await c.raw("GET", "/api/tasks/history?from=2026-03-02&to=2026-03-01")).status).toBe(400)
    expect((await c.raw("GET", "/api/tasks/history?from=2025-01-01&to=2026-06-01")).status).toBe(400)
    expect((await c.raw("GET", "/api/tasks/history?from=march&to=2026-03-01")).status).toBe(400)
    expect((await new Client(server.url).raw("GET", "/api/tasks/history?from=2026-03-01&to=2026-03-02")).status).toBe(401)
  })
})
