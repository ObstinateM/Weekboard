import { randomBytes, scrypt, timingSafeEqual } from "node:crypto"
import { Effect } from "effect"

const N = 16384
const R = 8
const P = 1
const KEYLEN = 64

const derive = (password: string, salt: Buffer, n = N, r = R, p = P) =>
  Effect.callback<Buffer>((resume) => {
    scrypt(password.normalize("NFKC"), salt, KEYLEN, { N: n, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      resume(err ? Effect.die(err) : Effect.succeed(key))
    )
  })

export const hashPassword = Effect.fn("hashPassword")(function*(password: string) {
  const salt = randomBytes(16)
  const key = yield* derive(password, salt)
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`
})

export const verifyPassword = Effect.fn("verifyPassword")(function*(password: string, stored: string) {
  const [scheme, n, r, p, salt, hash] = stored.split("$")
  if (scheme !== "scrypt" || !salt || !hash) return false
  const expected = Buffer.from(hash, "base64url")
  const key = yield* derive(password, Buffer.from(salt, "base64url"), Number(n), Number(r), Number(p))
  return key.length === expected.length && timingSafeEqual(key, expected)
})

const DUMMY = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

export const burnVerify = (password: string) => verifyPassword(password, DUMMY).pipe(Effect.asVoid)

export class RateLimiter {
  private readonly hits = new Map<string, Array<number>>()
  constructor(
    private readonly limit: number,
    private readonly windowMs: number
  ) {}

  blocked(key: string, now = Date.now()) {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    this.hits.set(key, recent)
    return recent.length >= this.limit
  }

  hit(key: string, now = Date.now()) {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs)
    recent.push(now)
    this.hits.set(key, recent)
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.every((t) => now - t >= this.windowMs)) this.hits.delete(k)
    }
  }

  clear(key: string) {
    this.hits.delete(key)
  }
}
