import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer } from "./harness"

let server: Running
let c: Client
beforeAll(async () => {
  server = await startServer()
  c = await Client.signup(server.url)
})
afterAll(() => server.stop())

const noteTasks = (id: string) => c.json("GET", `/api/notes/${id}/tasks`) as Promise<Array<any>>

describe("meeting notes", () => {
  it("turns action lines into tasks, relative to the note's date", async () => {
    const n = await c.json("POST", "/api/notes", {
      title: "Kickoff",
      date: "2026-09-21",
      time: "10:00",
      text: "Team sync #launch with @sam\n! Ship on Friday\n> Draft the plan ^fri\n> Book a room @sam !waiting"
    })
    expect(n.tags).toEqual(["#launch"])
    expect(n.people).toEqual(["@sam"])
    const tasks = await noteTasks(n.id)
    expect(tasks.map((t) => [t.title, t.day, t.status, t.tags, t.people])).toEqual([
      ["Draft the plan", "2026-09-25", "todo", ["#launch"], []],
      ["Book a room", null, "waiting", ["#launch"], ["@sam"]]
    ])
  })

  it("updates tasks when their line changes and removes untouched ones", async () => {
    const n = await c.json("POST", "/api/notes", { date: "2026-09-21", time: "11:00", text: "> First\n> Second\n> Third" })
    const [first, second] = await noteTasks(n.id)
    await c.json("PATCH", `/api/tasks/${second.id}`, { today: "2026-09-21", status: "doing" })
    await c.json("PATCH", `/api/notes/${n.id}`, { text: "> First, renamed" })
    const tasks = await noteTasks(n.id)
    expect(tasks.find((t) => t.id === first.id).title).toBe("First, renamed")
    expect(tasks.some((t) => t.id === second.id)).toBe(true)
    expect(tasks.some((t) => t.title === "Third")).toBe(false)
  })
})
