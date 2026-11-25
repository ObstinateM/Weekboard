import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer } from "./harness"

const today = "2026-09-25"
let server: Running
let alice: Client
let bob: Client
beforeAll(async () => {
  server = await startServer()
  alice = await Client.signup(server.url)
  bob = await Client.signup(server.url)
})
afterAll(() => server.stop())

const withBearer = (secret: string, method: string, path: string, body?: unknown) =>
  fetch(server.url + path, {
    method,
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  }).then(async (r) => ({ status: r.status, body: (r.status === 204 ? null : await r.json()) as any }))

describe("api tokens", () => {
  it("shows the secret once and lists the token by name and hint", async () => {
    const created = await alice.json("POST", "/api/tokens", { name: "hermes" })
    expect(created.secret).toMatch(/^wbt_[\w-]{40,}$/)
    expect(created.token).toMatchObject({ name: "hermes", hint: created.secret.slice(-4), lastUsedAt: null })
    const list = await alice.json("GET", "/api/tokens")
    expect(list.find((t: any) => t.id === created.token.id)).toEqual(created.token)
    expect(JSON.stringify(list)).not.toContain(created.secret)
  })

  it("acts as its owner on the API and records when it was used", async () => {
    const { secret, token } = await alice.json("POST", "/api/tokens", { name: "script" })
    const made = await withBearer(secret, "POST", "/api/tasks", { today, title: "From a script" })
    expect(made.status).toBe(200)
    expect((await alice.json("GET", "/api/tasks")).some((t: any) => t.id === made.body.id)).toBe(true)
    expect((await bob.json("GET", "/api/tasks")).some((t: any) => t.id === made.body.id)).toBe(false)
    const after = (await alice.json("GET", "/api/tokens")).find((t: any) => t.id === token.id)
    expect(after.lastUsedAt).toBeTruthy()
  })

  it("cannot manage tokens itself", async () => {
    const { secret } = await alice.json("POST", "/api/tokens", { name: "limited" })
    expect((await withBearer(secret, "GET", "/api/tokens")).status).toBe(401)
    expect((await withBearer(secret, "POST", "/api/tokens", { name: "escalate" })).status).toBe(401)
  })

  it("stops working once revoked, and only its owner can revoke it", async () => {
    const { secret, token } = await alice.json("POST", "/api/tokens", { name: "temporary" })
    expect((await bob.raw("DELETE", `/api/tokens/${token.id}`)).status).toBe(404)
    expect((await withBearer(secret, "GET", "/api/tasks")).status).toBe(200)
    expect((await alice.raw("DELETE", `/api/tokens/${token.id}`)).status).toBe(204)
    expect((await withBearer(secret, "GET", "/api/tasks")).status).toBe(401)
    expect((await alice.json("GET", "/api/tokens")).some((t: any) => t.id === token.id)).toBe(false)
  })

  it("rejects unknown tokens and empty names", async () => {
    expect((await withBearer("wbt_not-a-real-token", "GET", "/api/tasks")).status).toBe(401)
    expect((await withBearer("something-else", "GET", "/api/tasks")).status).toBe(401)
    expect((await alice.raw("POST", "/api/tokens", { name: "   " })).status).toBe(400)
  })
})
