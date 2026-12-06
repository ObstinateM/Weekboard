import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer } from "./harness"

let server: Running
let alice: Client
let aliceToken: string
let bobToken: string
beforeAll(async () => {
  server = await startServer({ TIME_ZONE: "Pacific/Kiritimati" })
  alice = await Client.signup(server.url)
  const bob = await Client.signup(server.url)
  aliceToken = (await alice.json("POST", "/api/tokens", { name: "mcp" })).secret
  bobToken = (await bob.json("POST", "/api/tokens", { name: "mcp" })).secret
})
afterAll(() => server.stop())

const PROTOCOL = "2025-06-18"

// A minimal Streamable HTTP client: one session per token, replies as JSON or as server-sent events.
class Mcp {
  session: string | undefined
  id = 0
  constructor(readonly headers: Record<string, string>) {}

  async post(body: unknown) {
    return fetch(`${server.url}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(this.session ? { "mcp-session-id": this.session, "mcp-protocol-version": PROTOCOL } : {}),
        ...this.headers
      },
      body: JSON.stringify(body)
    })
  }

  async request(method: string, params?: unknown) {
    const id = ++this.id
    const r = await this.post({ jsonrpc: "2.0", id, method, params })
    if (r.status !== 200) throw new Error(`${method} → ${r.status} ${await r.text()}`)
    this.session ??= r.headers.get("mcp-session-id") ?? undefined
    const text = await r.text()
    const messages = (r.headers.get("content-type") ?? "").includes("text/event-stream")
      ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5)))
      : [JSON.parse(text)]
    const reply = messages.find((m) => m.id === id)
    if (reply.error) throw new Error(`${method} → ${JSON.stringify(reply.error)}`)
    return reply.result
  }

  static async connect(token: string) {
    const c = new Mcp({ authorization: `Bearer ${token}` })
    await c.request("initialize", { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "test", version: "0" } })
    await c.post({ jsonrpc: "2.0", method: "notifications/initialized" })
    return c
  }

  async call(name: string, args: Record<string, unknown> = {}) {
    const result = await this.request("tools/call", { name, arguments: args })
    const text = result.content[0]?.text ?? "null"
    return { isError: result.isError === true, value: result.isError ? text : JSON.parse(text) }
  }
}

describe("mcp", () => {
  it("refuses a request without a valid token, cookie or not", async () => {
    const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "t", version: "0" } } }
    const none = await new Mcp({}).post(init)
    expect(none.status).toBe(401)
    expect(none.headers.get("www-authenticate")).toContain("Bearer")
    expect((await new Mcp({ cookie: alice.cookie }).post(init)).status).toBe(401)
    expect((await new Mcp({ authorization: "Bearer wbt_revoked-or-made-up" }).post(init)).status).toBe(401)
  })

  it("lists the planner tools, reads marked read-only", async () => {
    const c = await Mcp.connect(aliceToken)
    const { tools } = await c.request("tools/list")
    const names = tools.map((t: any) => t.name).sort()
    expect(names).toEqual([
      "add_retro_point",
      "archive_task",
      "create_note",
      "create_task",
      "get_board",
      "get_daily",
      "get_note",
      "get_retro",
      "get_task",
      "list_notes",
      "list_tasks",
      "list_views",
      "restore_task",
      "task_history",
      "update_note",
      "update_task"
    ])
    const byName = Object.fromEntries(tools.map((t: any) => [t.name, t]))
    expect(byName.list_tasks.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false })
    expect(byName.create_task.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false })
  })

  it("plans, moves and closes a task for the token's owner only", async () => {
    const a = await Mcp.connect(aliceToken)
    const b = await Mcp.connect(bobToken)
    const created = await a.call("create_task", { title: "Write the launch post", day: "2026-12-01", tags: ["#launch"], people: ["@marie"] })
    expect(created.isError).toBe(false)
    expect(created.value).toMatchObject({ title: "Write the launch post", status: "todo", day: "2026-12-01", tags: ["#launch"] })

    const listed = await a.call("list_tasks", { filter: "#launch @marie" })
    expect(listed.value.tasks.map((t: any) => t.id)).toContain(created.value.id)
    expect((await b.call("list_tasks")).value.tasks.some((t: any) => t.id === created.value.id)).toBe(false)
    expect((await b.call("get_task", { id: created.value.id })).isError).toBe(true)

    const moved = await a.call("update_task", { id: created.value.id, day: null, status: "doing" })
    expect(moved.value).toMatchObject({ day: null, status: "doing" })
    expect((await a.call("list_tasks", { inbox: true })).value.tasks.some((t: any) => t.id === created.value.id)).toBe(true)

    const done = await a.call("update_task", { id: created.value.id, status: "done" })
    expect(done.value.status).toBe("done")
    expect((await a.call("list_tasks")).value.tasks.some((t: any) => t.id === created.value.id)).toBe(false)
    const history = await a.call("get_task", { id: created.value.id })
    expect(history.value.events.map((e: any) => e.kind)).toContain("done")
  })

  it("dates today in the server's TIME_ZONE", async () => {
    const a = await Mcp.connect(aliceToken)
    const expected = new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Kiritimati" }).format(new Date())
    expect((await a.call("list_tasks")).value.today).toBe(expected)
  })

  it("archives and restores", async () => {
    const a = await Mcp.connect(aliceToken)
    const t = (await a.call("create_task", { title: "Disposable" })).value
    expect((await a.call("archive_task", { id: t.id })).value).toEqual({ archived: t.id })
    expect((await a.call("list_tasks")).value.tasks.some((x: any) => x.id === t.id)).toBe(false)
    expect((await a.call("restore_task", { id: t.id })).value.id).toBe(t.id)
  })

  it("explains a failure instead of hiding it", async () => {
    const a = await Mcp.connect(aliceToken)
    const missing = await a.call("update_task", { id: "00000000-0000-0000-0000-000000000000", status: "done" })
    expect(missing).toEqual({ isError: true, value: "No such task" })
  })

  it("writes a note whose action lines become tasks", async () => {
    const a = await Mcp.connect(aliceToken)
    const note = (await a.call("create_note", { title: "Standup", time: "09:30", text: "! ship on monday\n> email the printer #launch" })).value
    expect(note).toMatchObject({ title: "Standup", time: "09:30", canEdit: true })
    const read = (await a.call("get_note", { id: note.id })).value
    expect(read.tasks).toEqual([expect.objectContaining({ title: "email the printer", tags: ["#launch"], sourceNote: { id: note.id, title: "Standup" } })])
    expect((await a.call("list_notes", { search: "printer" })).value.notes.map((n: any) => n.id)).toEqual([note.id])
  })

  it("reads and writes areas", async () => {
    const a = await Mcp.connect(aliceToken)
    const home = (await a.call("create_task", { title: "Water the plants", area: "personal" })).value
    const desk = (await a.call("create_task", { title: "Answer the auditor" })).value
    expect(home.area).toBe("personal")
    expect(desk.area).toBe("work")
    const personal = (await a.call("list_tasks", { area: "personal" })).value.tasks.map((t: any) => t.id)
    expect(personal).toContain(home.id)
    expect(personal).not.toContain(desk.id)
    expect((await a.call("list_tasks", { filter: "~work" })).value.tasks.map((t: any) => t.id)).toContain(desk.id)
    expect((await a.call("update_task", { id: desk.id, area: "personal" })).value.area).toBe("personal")
    const note = (await a.call("create_note", { title: "Family", area: "personal", text: "> plan the holidays" })).value
    expect(note.area).toBe("personal")
    expect((await a.call("get_note", { id: note.id })).value.tasks[0].area).toBe("personal")
  })

  it("gives the daily and the retro, and notes points for it", async () => {
    const a = await Mcp.connect(aliceToken)
    const today = (await a.call("list_tasks")).value.today
    await a.call("create_task", { title: "Wait for the printer", status: "waiting", day: today, people: ["@printer"] })
    const daily = (await a.call("get_daily")).value
    expect(daily.today).toBe(today)
    expect(daily.stuck.map((s: any) => [s.task.title, s.since])).toContainEqual(["Wait for the printer", today])
    expect(daily.text).toContain("- Wait for the printer: waiting on @printer, since today")

    const point = await a.call("add_retro_point", { text: "The printer always answers late" })
    expect(point.value).toMatchObject({ text: "The printer always answers late", day: today })
    const retro = (await a.call("create_note", { title: "Sprint retro", kind: "retro", area: "personal" })).value
    expect(retro).toMatchObject({ kind: "retro", area: "work" })
    const prep = (await a.call("get_retro")).value
    expect(prep.note).toMatchObject({ id: retro.id })
    expect(prep.points.map((p: any) => p.text)).toContain("The printer always answers late")
    expect(prep.stuck.map((s: any) => s.task.title)).toContain("Wait for the printer")
    expect((await a.call("get_retro", { note: "00000000-0000-0000-0000-000000000000" })).isError).toBe(true)
  })
})
