import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer, uniqueEmail } from "./harness"

let server: Running
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())

describe("sharing", () => {
  it("shares a note read-only with another account, by email", async () => {
    const owner = await Client.signup(server.url)
    const email = uniqueEmail("guest")
    const n = await owner.json("POST", "/api/notes", { title: "Plan", date: "2026-09-25", time: "09:00", text: "> Do it" })
    const shared = await owner.json("POST", `/api/notes/${n.id}/shares`, { email })
    expect(shared.shares).toEqual([{ email, name: null }])

    const guest = await Client.signup(server.url, email, "guest password!", "Guest")
    const seen = (await guest.json("GET", "/api/notes")).find((x: any) => x.id === n.id)
    expect(seen).toMatchObject({ title: "Plan", canEdit: false, shares: [] })
    expect((await guest.raw("PATCH", `/api/notes/${n.id}`, { title: "Mine now" })).status).toBe(403)
    expect(await guest.json("GET", `/api/notes/${n.id}/tasks`)).toHaveLength(1)

    await owner.json("POST", `/api/notes/${n.id}/shares/remove`, { email })
    expect((await guest.json("GET", "/api/notes")).some((x: any) => x.id === n.id)).toBe(false)
  })

  it("publishes a note on a public link that can be turned off", async () => {
    const owner = await Client.signup(server.url)
    const n = await owner.json("POST", "/api/notes", { title: "Public", date: "2026-09-25", time: "09:00", text: "hello" })
    const on = await owner.json("POST", `/api/notes/${n.id}/public`, { enabled: true })
    const anon = new Client(server.url)
    expect((await anon.json("GET", `/api/public/notes/${on.publicToken}`)).note.title).toBe("Public")
    await owner.json("POST", `/api/notes/${n.id}/public`, { enabled: false })
    expect((await anon.raw("GET", `/api/public/notes/${on.publicToken}`)).status).toBe(404)
  })

  it("serves a saved view's board without task notes", async () => {
    const owner = await Client.signup(server.url)
    await owner.json("POST", "/api/tasks", { today: "2026-09-25", title: "Visible", tags: ["#team"], notes: "private" })
    await owner.json("POST", "/api/tasks", { today: "2026-09-25", title: "Hidden", tags: ["#home"] })
    const v = await owner.json("POST", "/api/views", { name: "team", groupBy: "status", filter: "#team", hideDone: true, blockersOnly: false })
    const pub = await owner.json("POST", `/api/views/${v.id}/public`, { enabled: true })
    const board = await new Client(server.url).json("GET", `/api/public/views/${pub.publicToken}`)
    expect(board.tasks.map((t: any) => t.title)).toEqual(["Visible"])
    expect(board.tasks[0].notes).toBe("")
  })
})
