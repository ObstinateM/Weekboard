import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer } from "./harness"

const today = "2026-09-25"
let server: Running
let c: Client
beforeAll(async () => {
  server = await startServer()
  c = await Client.signup(server.url)
})
afterAll(() => server.stop())

const create = (body: Record<string, unknown>) => c.json("POST", "/api/tasks", { today, ...body })
const patch = (id: string, body: Record<string, unknown>) => c.json("PATCH", `/api/tasks/${id}`, { today, ...body })
const list = () => c.json("GET", "/api/tasks") as Promise<Array<any>>

describe("tasks", () => {
  it("creates a task with every field", async () => {
    const t = await create({ title: "  Write the spec  ", day: "2026-09-26", tags: ["#work"], people: ["@sam"], notes: "context" })
    expect(t).toMatchObject({ title: "Write the spec", status: "todo", day: "2026-09-26", tags: ["#work"], people: ["@sam"], notes: "context", slip: 0 })
  })

  it("rejects an empty title", async () => {
    expect((await c.raw("POST", "/api/tasks", { title: "", today })).status).toBe(400)
  })

  it("records the day a task is done and plans it for today", async () => {
    const t = await create({ title: "Old one", day: "2026-09-20" })
    const done = await patch(t.id, { status: "done" })
    expect(done).toMatchObject({ status: "done", doneOn: today, day: today })
    const reopened = await patch(t.id, { status: "todo" })
    expect(reopened.doneOn).toBeNull()
  })

  it("files a task ticked off late on the earlier day it was finished", async () => {
    const t = await create({ title: "Forgot to tick", day: today, tags: ["#work"] })
    const done = await patch(t.id, { status: "done", doneOn: "2026-09-24" })
    expect(done).toMatchObject({ status: "done", doneOn: "2026-09-24", day: "2026-09-24" })
    const dropped = await create({ title: "Dropped, then done after all", day: "2026-09-22", status: "dropped" })
    expect(await patch(dropped.id, { status: "done", doneOn: "2026-09-24" })).toMatchObject({ doneOn: "2026-09-24", day: "2026-09-24" })
    expect((await c.raw("PATCH", `/api/tasks/${t.id}`, { today, status: "done", doneOn: "2026-09-26" })).status).toBe(400)
  })

  it("blocks on open dependencies, unblocks when they close, refuses loops", async () => {
    const a = await create({ title: "Get keys" })
    const b = await create({ title: "Use keys", deps: [a.id] })
    expect(b.status).toBe("blocked")
    expect((await c.raw("PATCH", `/api/tasks/${a.id}`, { today, deps: [b.id] })).status).toBe(400)
    await patch(a.id, { status: "done" })
    const after = (await list()).find((t) => t.id === b.id)
    expect(after.status).toBe("todo")
  })

  it("rolls unfinished tasks into today and counts the slip", async () => {
    const late = await create({ title: "Late", day: "2026-09-23" })
    const closed = await create({ title: "Closed", day: "2026-09-23", status: "done" })
    const r = await c.json("POST", "/api/tasks/rollover", { today })
    expect(r.rolled).toBeGreaterThanOrEqual(1)
    const all = await list()
    expect(all.find((t) => t.id === late.id)).toMatchObject({ day: today, slip: 1 })
    expect(all.find((t) => t.id === closed.id).slip).toBe(0)
  })

  it("adds a slip when a task is carried by hand", async () => {
    const t = await create({ title: "Carry me", day: "2026-09-24" })
    expect((await patch(t.id, { day: today, carried: true })).slip).toBe(1)
  })

  it("keeps each user's tasks private", async () => {
    const t = await create({ title: "Mine" })
    const other = await Client.signup(server.url)
    expect((await other.json("GET", "/api/tasks")).some((x: any) => x.id === t.id)).toBe(false)
    expect((await other.raw("PATCH", `/api/tasks/${t.id}`, { today, title: "Theirs" })).status).toBe(404)
  })

  it("stores the carry-over preference", async () => {
    expect((await c.json("PATCH", "/api/me/settings", { carryMode: "tray" })).carryMode).toBe("tray")
  })
})
