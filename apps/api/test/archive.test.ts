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

const tasks = () => c.json("GET", "/api/tasks") as Promise<Array<any>>
const archive = () => c.json("GET", "/api/archive") as Promise<{ tasks: Array<any>; notes: Array<any> }>

describe("archive", () => {
  it("archives instead of deleting, and restores", async () => {
    const t = await c.json("POST", "/api/tasks", { today, title: "Archive me" })
    expect((await c.raw("DELETE", `/api/tasks/${t.id}`)).status).toBe(204)
    expect((await tasks()).some((x) => x.id === t.id)).toBe(false)
    expect((await archive()).tasks.find((x) => x.id === t.id).archivedAt).toBeTruthy()
    expect((await c.raw("PATCH", `/api/tasks/${t.id}`, { today, title: "x" })).status).toBe(404)
    await c.json("POST", `/api/archive/tasks/${t.id}/restore`)
    expect((await tasks()).some((x) => x.id === t.id)).toBe(true)
  })

  it("unblocks dependents on archive and blocks them again on restore", async () => {
    const a = await c.json("POST", "/api/tasks", { today, title: "Dependency" })
    const b = await c.json("POST", "/api/tasks", { today, title: "Dependent", deps: [a.id] })
    await c.raw("DELETE", `/api/tasks/${a.id}`)
    expect((await tasks()).find((x) => x.id === b.id)).toMatchObject({ status: "todo", deps: [] })
    await c.json("POST", `/api/archive/tasks/${a.id}/restore`)
    expect((await tasks()).find((x) => x.id === b.id)).toMatchObject({ status: "blocked", deps: [a.id] })
  })

  it("archives a note with its untouched actions and restores them together", async () => {
    const n = await c.json("POST", "/api/notes", { date: today, time: "09:00", text: "> Untouched\n> Started" })
    const [untouched, started] = await c.json("GET", `/api/notes/${n.id}/tasks`)
    await c.json("PATCH", `/api/tasks/${started.id}`, { today, status: "doing" })
    await c.raw("DELETE", `/api/notes/${n.id}`)
    const a = await archive()
    expect(a.notes.some((x) => x.id === n.id)).toBe(true)
    expect(a.tasks.some((x) => x.id === untouched.id)).toBe(true)
    expect((await tasks()).some((x) => x.id === started.id)).toBe(true)
    await c.json("POST", `/api/archive/notes/${n.id}/restore`)
    expect((await tasks()).some((x) => x.id === untouched.id)).toBe(true)
  })

  it("deletes for good only from the archive", async () => {
    const t = await c.json("POST", "/api/tasks", { today, title: "Gone" })
    expect((await c.raw("DELETE", `/api/archive/tasks/${t.id}`)).status).toBe(404)
    await c.raw("DELETE", `/api/tasks/${t.id}`)
    expect((await c.raw("DELETE", `/api/archive/tasks/${t.id}`)).status).toBe(204)
    expect((await archive()).tasks.some((x) => x.id === t.id)).toBe(false)
  })

  it("empties the archive", async () => {
    const t = await c.json("POST", "/api/tasks", { today, title: "Bye" })
    await c.raw("DELETE", `/api/tasks/${t.id}`)
    expect((await c.raw("DELETE", "/api/archive")).status).toBe(204)
    expect(await archive()).toEqual({ tasks: [], notes: [] })
  })
})
