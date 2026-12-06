import { Context, Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { Invalid, NotFound, RetroPoint, type RetroPointCreate } from "@weekboard/domain"
import { type Row, str } from "./rows"
import { isUuid } from "./Tasks"

const COLUMNS = `id::text AS id, text, day::text AS day, to_json(created_at)#>>'{}' AS created_at`

const toPoint = (r: Row) => new RetroPoint({ id: str(r.id), text: str(r.text), day: str(r.day), createdAt: str(r.createdAt) })

// Lines noted during a sprint for the next retro. Only their author ever reads them.
export class RetroPoints extends Context.Service<RetroPoints, {
  list(userId: string): Effect.Effect<ReadonlyArray<RetroPoint>>
  between(userId: string, from: string, to: string): Effect.Effect<ReadonlyArray<RetroPoint>>
  create(userId: string, input: RetroPointCreate): Effect.Effect<RetroPoint, Invalid>
  remove(userId: string, id: string): Effect.Effect<void, NotFound>
}>()("weekboard/RetroPoints") {
  static readonly layer = Layer.effect(
    RetroPoints,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const cols = sql.literal(COLUMNS)

      const list = Effect.fn("RetroPoints.list")(function*(userId: string) {
        const rows = yield* sql<Row>`SELECT ${cols} FROM retro_points WHERE user_id = ${userId}::uuid ORDER BY day, created_at`
        return rows.map(toPoint)
      }, Effect.orDie)

      const between = Effect.fn("RetroPoints.between")(function*(userId: string, from: string, to: string) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM retro_points
          WHERE user_id = ${userId}::uuid AND day BETWEEN ${from}::date AND ${to}::date ORDER BY day, created_at`
        return rows.map(toPoint)
      }, Effect.orDie)

      const create = Effect.fn("RetroPoints.create")(function*(userId: string, input: RetroPointCreate) {
        const text = input.text.trim()
        if (!text) return yield* new Invalid({ message: "A point needs some text" })
        const rows = yield* sql<Row>`
          INSERT INTO retro_points (user_id, text, day) VALUES (${userId}::uuid, ${text}, ${input.day}::date) RETURNING ${cols}`.pipe(Effect.orDie)
        return toPoint(rows[0]!)
      })

      const remove = Effect.fn("RetroPoints.remove")(function*(userId: string, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such point" })
        const rows = yield* sql<Row>`DELETE FROM retro_points WHERE id = ${id}::uuid AND user_id = ${userId}::uuid RETURNING id`.pipe(Effect.orDie)
        if (rows.length === 0) return yield* new NotFound({ message: "No such point" })
      })

      return RetroPoints.of({ list, between, create, remove })
    })
  )
}
