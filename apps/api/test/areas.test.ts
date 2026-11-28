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

const createTask = (body: Record<string, unknown>) => c.json("POST", "/api/tasks", { today, ...body })
const noteTasks = (id: string) => c.json("GET", `/api/notes/${id}/tasks`) as Promise<Array<any>>

describe("areas", () => {
  it("files new tasks under the user's default area, work until it changes", async () => {
    expect((await c.json("GET", "/api/me")).defaultArea).toBe("work")
    expect((await createTask({ title: "Before" })).area).toBe("work")

    const me = await c.json("PATCH", "/api/me/settings", { defaultArea: "personal" })
    expect(me).toMatchObject({ defaultArea: "personal", carryMode: "auto" })
    expect((await createTask({ title: "After" })).area).toBe("personal")
    expect((await createTask({ title: "Explicit", area: "work" })).area).toBe("work")

    // Changing one setting leaves the other alone.
    expect(await c.json("PATCH", "/api/me/settings", { carryMode: "tray" })).toMatchObject({ carryMode: "tray", defaultArea: "personal" })
    await c.json("PATCH", "/api/me/settings", { defaultArea: "work", carryMode: "auto" })
  })

  it("moves a task to the other area and rejects unknown areas", async () => {
    const t = await createTask({ title: "Movable" })
    expect((await c.json("PATCH", `/api/tasks/${t.id}`, { today, area: "personal" })).area).toBe("personal")
    expect((await c.raw("PATCH", `/api/tasks/${t.id}`, { today, area: "home" })).status).toBe(400)
    expect((await c.raw("POST", "/api/tasks", { today, title: "Nope", area: "home" })).status).toBe(400)
  })

  it("gives tasks from a note the note's area unless their line names one", async () => {
    const n = await c.json("POST", "/api/notes", {
      area: "personal",
      date: "2026-09-21",
      time: "18:00",
      text: "> Call the agency\n> Send the payslips ~work"
    })
    expect(n.area).toBe("personal")
    expect((await noteTasks(n.id)).map((t) => [t.title, t.area])).toEqual([
      ["Call the agency", "personal"],
      ["Send the payslips", "work"]
    ])
  })

  it("takes the default area for a note, and moves its tasks when the note moves", async () => {
    const n = await c.json("POST", "/api/notes", { date: "2026-09-22", time: "09:00", text: "> Draft the agenda\n> Book a dentist ~personal" })
    expect(n.area).toBe("work")
    const moved = await c.json("PATCH", `/api/notes/${n.id}`, { area: "personal" })
    expect(moved.area).toBe("personal")
    expect((await noteTasks(n.id)).map((t) => [t.title, t.area])).toEqual([
      ["Draft the agenda", "personal"],
      ["Book a dentist", "personal"]
    ])
    await c.json("PATCH", `/api/notes/${n.id}`, { area: "work" })
    expect((await noteTasks(n.id)).map((t) => [t.title, t.area])).toEqual([
      ["Draft the agenda", "work"],
      ["Book a dentist", "personal"]
    ])
  })

  it("filters saved views by area", async () => {
    await createTask({ title: "Only at home", area: "personal", tags: ["#areaview"] })
    await createTask({ title: "Only at work", area: "work", tags: ["#areaview"] })
    const view = await c.json("POST", "/api/views", { name: "Work only", groupBy: "status", filter: "#areaview ~work", hideDone: true, blockersOnly: false })
    const board = await c.json("GET", `/api/views/${view.id}/board`)
    expect(board.tasks.map((t: any) => t.title)).toEqual(["Only at work"])
  })
})
