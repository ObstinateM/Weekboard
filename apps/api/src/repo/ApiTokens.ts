import { createHash, randomBytes } from "node:crypto"
import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { ApiToken, ApiTokenCreated, Invalid, NotFound } from "@weekboard/domain"
import type { SessionUser } from "../auth/Sessions"
import { type Row, str, strOrNull } from "./rows"
import { isUuid } from "./Tasks"

export const TOKEN_PREFIX = "wbt_"
export const MAX_TOKENS = 20
const MAX_NAME = 60

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex")

const COLUMNS = `id::text AS id, name, hint, to_json(created_at)#>>'{}' AS created_at, to_json(last_used_at)#>>'{}' AS last_used_at`

const toToken = (r: Row) =>
  new ApiToken({ id: str(r.id), name: str(r.name), hint: str(r.hint), createdAt: str(r.createdAt), lastUsedAt: strOrNull(r.lastUsedAt) })

export class ApiTokens extends Context.Service<ApiTokens, {
  list(userId: string): Effect.Effect<ReadonlyArray<ApiToken>>
  create(userId: string, name: string): Effect.Effect<ApiTokenCreated, Invalid>
  revoke(userId: string, id: string): Effect.Effect<void, NotFound>
  lookup(secret: string): Effect.Effect<Option.Option<SessionUser>>
}>()("weekboard/ApiTokens") {
  static readonly layer = Layer.effect(
    ApiTokens,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const cols = sql.literal(COLUMNS)

      const list = Effect.fn("ApiTokens.list")(function*(userId: string) {
        const rows = yield* sql<Row>`SELECT ${cols} FROM api_tokens WHERE user_id = ${userId}::uuid ORDER BY created_at DESC`
        return rows.map(toToken)
      }, Effect.orDie)

      const create = Effect.fn("ApiTokens.create")(function*(userId: string, rawName: string) {
        const name = rawName.trim()
        if (!name) return yield* new Invalid({ message: "Give the token a name, so you know what it is for" })
        if (name.length > MAX_NAME) return yield* new Invalid({ message: `Keep the name under ${MAX_NAME} characters` })
        const count = yield* sql<Row>`SELECT count(*)::int AS n FROM api_tokens WHERE user_id = ${userId}::uuid`.pipe(Effect.orDie)
        if (Number(count[0]?.n ?? 0) >= MAX_TOKENS) {
          return yield* new Invalid({ message: `You already have ${MAX_TOKENS} tokens. Revoke one you no longer use first.` })
        }
        const secret = TOKEN_PREFIX + randomBytes(32).toString("base64url")
        const rows = yield* sql<Row>`
          INSERT INTO api_tokens (user_id, name, token_hash, hint)
          VALUES (${userId}::uuid, ${name}, ${hash(secret)}, ${secret.slice(-4)})
          RETURNING ${cols}`.pipe(Effect.orDie)
        return new ApiTokenCreated({ token: toToken(rows[0]!), secret })
      })

      const revoke = Effect.fn("ApiTokens.revoke")(function*(userId: string, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such token" })
        const rows = yield* sql<Row>`DELETE FROM api_tokens WHERE id = ${id}::uuid AND user_id = ${userId}::uuid RETURNING id`.pipe(Effect.orDie)
        if (rows.length === 0) return yield* new NotFound({ message: "No such token" })
      })

      const lookup = Effect.fn("ApiTokens.lookup")(function*(secret: string) {
        if (!secret.startsWith(TOKEN_PREFIX)) return Option.none<SessionUser>()
        const rows = yield* sql<Row>`
          UPDATE api_tokens t SET last_used_at = now()
          FROM users u
          WHERE t.token_hash = ${hash(secret)} AND u.id = t.user_id
          RETURNING u.id::text AS id, u.email, u.name`
        return Option.fromNullishOr(rows[0]).pipe(
          Option.map((r): SessionUser => ({ id: str(r.id), email: str(r.email), name: str(r.name) }))
        )
      }, Effect.orDie)

      return ApiTokens.of({ list, create, revoke, lookup })
    })
  )
}
