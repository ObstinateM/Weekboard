import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, type Running, startServer, uniqueEmail } from "./harness"

let server: Running
beforeAll(async () => {
  server = await startServer()
})
afterAll(() => server.stop())

describe("password accounts", () => {
  it("signs up, reads the profile, signs out", async () => {
    const email = uniqueEmail("ada")
    const c = await Client.signup(server.url, email, "correct horse battery", "Ada")
    expect(c.cookie).toMatch(/^wb_session=/)
    const me = await c.json("GET", "/api/me")
    expect(me).toMatchObject({ email, name: "Ada", carryMode: "auto" })
    await c.json("POST", "/auth/logout")
    expect((await c.raw("GET", "/api/me")).status).toBe(401)
  })

  it("rejects requests without a session", async () => {
    const r = await new Client(server.url).raw("GET", "/api/tasks")
    expect(r.status).toBe(401)
    expect(r.body._tag).toBe("Unauthorized")
  })

  it("signs in with the right password only", async () => {
    const email = uniqueEmail()
    await Client.signup(server.url, email, "a long enough password")
    const wrong = new Client(server.url)
    expect((await wrong.raw("POST", "/auth/password/login", { email, password: "nope nope nope" })).status).toBe(401)
    const right = new Client(server.url)
    expect((await right.raw("POST", "/auth/password/login", { email: email.toUpperCase(), password: "a long enough password" })).status).toBe(200)
    expect((await right.json("GET", "/api/me")).email).toBe(email)
  })

  it("refuses duplicate emails, short passwords and bad addresses", async () => {
    const email = uniqueEmail()
    await Client.signup(server.url, email)
    const c = new Client(server.url)
    expect((await c.raw("POST", "/auth/password/signup", { email, password: "another long one" })).status).toBe(409)
    expect((await c.raw("POST", "/auth/password/signup", { email: uniqueEmail(), password: "short" })).status).toBe(400)
    expect((await c.raw("POST", "/auth/password/signup", { email: "not-an-email", password: "long enough password" })).status).toBe(400)
  })

  it("locks an email after repeated failures", async () => {
    const email = uniqueEmail("locked")
    await Client.signup(server.url, email, "the real password")
    const c = new Client(server.url)
    for (let i = 0; i < 10; i++) await c.raw("POST", "/auth/password/login", { email, password: `guess ${i} guess` })
    const r = await c.raw("POST", "/auth/password/login", { email, password: "the real password" })
    expect(r.status).toBe(429)
  })

  it("advertises the enabled sign-in methods", async () => {
    const opts = await new Client(server.url).json("GET", "/api/public/auth")
    expect(opts).toEqual({ password: true, signup: true, oidc: null })
  })
})
