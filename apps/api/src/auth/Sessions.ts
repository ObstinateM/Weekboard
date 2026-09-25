import { createHash, randomBytes } from "node:crypto"
import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { type Row, str } from "../repo/rows"

export const SESSION_DAYS = 30
const hash = (token: string) => createHash("sha256").update(token).digest("hex")

export interface SessionUser {
  readonly id: string
  readonly email: string
  readonly name: string
}

export class Sessions extends Context.Service<Sessions, {
  create(userId: string): Effect.Effect<string>
  lookup(token: string): Effect.Effect<Option.Option<SessionUser>>
  revoke(token: string): Effect.Effect<void>
}>()("weekboard/Sessions") {
  static readonly layer = Layer.effect(
    Sessions,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient

      const create = Effect.fn("Sessions.create")(function*(userId: string) {
        const token = randomBytes(32).toString("base64url")
        yield* sql`
          INSERT INTO sessions (token_hash, user_id, expires_at)
          VALUES (${hash(token)}, ${userId}::uuid, now() + make_interval(days => ${SESSION_DAYS}))`
        yield* sql`DELETE FROM sessions WHERE expires_at < now()`
        return token
      }, Effect.orDie)

      const lookup = Effect.fn("Sessions.lookup")(function*(token: string) {
        if (!token) return Option.none<SessionUser>()
        const rows = yield* sql<Row>`
          SELECT u.id::text AS id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ${hash(token)} AND s.expires_at > now()`
        return Option.fromNullishOr(rows[0]).pipe(
          Option.map((r): SessionUser => ({ id: str(r.id), email: str(r.email), name: str(r.name) }))
        )
      }, Effect.orDie)

      const revoke = Effect.fn("Sessions.revoke")(function*(token: string) {
        yield* sql`DELETE FROM sessions WHERE token_hash = ${hash(token)}`
      }, Effect.orDie)

      return Sessions.of({ create, lookup, revoke })
    })
  )
}
