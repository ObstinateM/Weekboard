import { createServer } from "node:net"
import { Effect, Fiber, Layer } from "effect"
import { TEST_DATABASE_URL } from "./global-setup"

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const srv = createServer()
    srv.listen(0, () => {
      const address = srv.address()
      const port = typeof address === "object" && address ? address.port : 0
      srv.close(() => resolve(port))
    })
    srv.on("error", reject)
  })

export interface Running {
  readonly url: string
  readonly stop: () => Promise<void>
}

export const startServer = async (env: Record<string, string> = {}): Promise<Running> => {
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  Object.assign(process.env, {
    DATABASE_URL: TEST_DATABASE_URL,
    PORT: String(port),
    PUBLIC_URL: url,
    STATIC_DIR: "does-not-exist",
    PASSWORD_LOGIN: "true",
    SIGNUP: "true",
    ...env
  })
  const { ServerLive } = await import("../src/server")
  const fiber = Effect.runFork(Layer.launch(ServerLive))
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${url}/api/public/health`)
      if (r.ok) break
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  return { url, stop: () => Effect.runPromise(Fiber.interrupt(fiber)).then(() => undefined) }
}

let counter = 0
export const uniqueEmail = (prefix = "user") => `${prefix}-${Date.now().toString(36)}-${++counter}@example.test`

export class Client {
  cookie = ""
  constructor(readonly base: string) {}

  async raw(method: string, path: string, body?: unknown) {
    const r = await fetch(this.base + path, {
      method,
      redirect: "manual",
      headers: { "content-type": "application/json", ...(this.cookie ? { cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    const set = r.headers.get("set-cookie")
    if (set) this.cookie = set.split(";")[0]!
    const text = await r.text()
    let json: any = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text
    }
    return { status: r.status, body: json }
  }

  async json(method: string, path: string, body?: unknown) {
    const r = await this.raw(method, path, body)
    if (r.status >= 400) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`)
    return r.body
  }

  static async signup(base: string, email = uniqueEmail(), password = "correct horse battery", name?: string) {
    const c = new Client(base)
    await c.json("POST", "/auth/password/signup", { email, password, name })
    return c
  }
}
