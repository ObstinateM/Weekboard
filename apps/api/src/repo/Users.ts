import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { type CarryMode, Me } from "@weekboard/domain"
import { type Row, str } from "./rows"

const toMe = (r: Row) => new Me({ id: str(r.id), email: str(r.email), name: str(r.name), carryMode: str(r.carryMode) as CarryMode })

export class Users extends Context.Service<Users, {
  upsert(input: { sub: string; email: string; name: string }): Effect.Effect<Me>
  get(id: string): Effect.Effect<Option.Option<Me>>
  setCarryMode(id: string, mode: CarryMode): Effect.Effect<Me>
  createLocal(input: { email: string; name: string; passwordHash: string }): Effect.Effect<Option.Option<Me>>
  findLocal(email: string): Effect.Effect<Option.Option<{ readonly id: string; readonly passwordHash: string }>>
}>()("weekboard/Users") {
  static readonly layer = Layer.effect(
    Users,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient

      const upsert = Effect.fn("Users.upsert")(function*(input: { sub: string; email: string; name: string }) {
        const rows = yield* sql<Row>`
          INSERT INTO users (sub, email, name) VALUES (${input.sub}, ${input.email}, ${input.name})
          ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name
          RETURNING id::text AS id, email, name, carry_mode`
        return toMe(rows[0]!)
      }, Effect.orDie)

      const get = Effect.fn("Users.get")(function*(id: string) {
        const rows = yield* sql<Row>`SELECT id::text AS id, email, name, carry_mode FROM users WHERE id = ${id}::uuid`
        return Option.fromNullishOr(rows[0]).pipe(Option.map(toMe))
      }, Effect.orDie)

      const setCarryMode = Effect.fn("Users.setCarryMode")(function*(id: string, mode: CarryMode) {
        const rows = yield* sql<Row>`
          UPDATE users SET carry_mode = ${mode} WHERE id = ${id}::uuid
          RETURNING id::text AS id, email, name, carry_mode`
        return toMe(rows[0]!)
      }, Effect.orDie)

      const createLocal = Effect.fn("Users.createLocal")(function*(input: { email: string; name: string; passwordHash: string }) {
        const rows = yield* sql<Row>`
          INSERT INTO users (sub, email, name, password_hash)
          VALUES (${`local:${input.email.toLowerCase()}`}, ${input.email}, ${input.name}, ${input.passwordHash})
          ON CONFLICT DO NOTHING
          RETURNING id::text AS id, email, name, carry_mode`
        return Option.fromNullishOr(rows[0]).pipe(Option.map(toMe))
      }, Effect.orDie)

      const findLocal = Effect.fn("Users.findLocal")(function*(email: string) {
        const rows = yield* sql<Row>`
          SELECT id::text AS id, password_hash FROM users
          WHERE lower(email) = lower(${email}) AND password_hash IS NOT NULL`
        return Option.fromNullishOr(rows[0]).pipe(Option.map((r) => ({ id: str(r.id), passwordHash: str(r.passwordHash) })))
      }, Effect.orDie)

      return Users.of({ upsert, get, setCarryMode, createLocal, findLocal })
    })
  )
}
