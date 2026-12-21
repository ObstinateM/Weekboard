import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { moveTo, taskFromLine } from "../../raycast/src/lib/actions"
import { connect } from "../../raycast/src/lib/client"
import { Client, type Running, startServer } from "./harness"

// The Raycast extension's client against the real server; Raycast itself is not involved.
const today = "2026-09-25"
let server: Running
let browser: Client
let token: string
beforeAll(async () => {
  server = await startServer()
  browser = await Client.signup(server.url)
  token = (await browser.json("POST", "/api/tokens", { name: "raycast" })).secret
})
afterAll(() => server.stop())

describe("raycast client", () => {
  it("adds a typed line as a task of the token's owner, in their default area", async () => {
    await browser.json("PATCH", "/api/me/settings", { defaultArea: "personal" })
    const api = connect({ url: `${server.url}/`, token: ` ${token} ` })
    const task = await api((c) => c.tasks.create({ payload: taskFromLine("Write the release notes #launch @sam ^tom !doing", today)! }))
    expect(task).toMatchObject({
      title: "Write the release notes",
      tags: ["#launch"],
      people: ["@sam"],
      day: "2026-09-26",
      status: "doing",
      area: "personal"
    })
    expect((await browser.json("GET", "/api/tasks")).map((t: any) => t.id)).toContain(task.id)
  })

  it("does not make a task out of tokens alone", () => {
    expect(taskFromLine("#launch ^fri", today)).toBeUndefined()
    expect(taskFromLine("  ", today)).toBeUndefined()
  })

  it("counts a carry-over when unfinished work leaves a past day, and only then", async () => {
    const api = connect({ url: server.url, token })
    const create = (day: string | null) => api((c) => c.tasks.create({ payload: { title: "Move me", day, today } }))
    const move = async (from: string | null, to: string | null) => {
      const task = await create(from)
      return api((c) => c.tasks.update({ params: { id: task.id }, payload: moveTo(task, to, today) }))
    }
    expect(await move("2026-09-23", today)).toMatchObject({ day: today, slip: 1 })
    expect(await move("2026-09-23", null)).toMatchObject({ day: null, slip: 0 })
    expect(await move(today, "2026-09-28")).toMatchObject({ day: "2026-09-28", slip: 0 })
  })

  it("reopens a dropped task when it is planned again", async () => {
    const api = connect({ url: server.url, token })
    const task = await api((c) => c.tasks.create({ payload: { title: "Second thoughts", status: "dropped", day: today, today } }))
    expect(await api((c) => c.tasks.update({ params: { id: task.id }, payload: moveTo(task, today, today) }))).toMatchObject({ status: "todo" })
  })

  it("says what to fix when the token or the URL is wrong", async () => {
    await expect(connect({ url: server.url, token: "wbt_nope" })((c) => c.tasks.list())).rejects.toThrow("API token is not valid")
    await expect(connect({ url: "http://127.0.0.1:1", token })((c) => c.tasks.list())).rejects.toThrow("Check the URL")
  })
})
