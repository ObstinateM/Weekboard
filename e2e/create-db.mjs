import { PgClient } from "@effect/sql-pg"
import { Effect, Redacted } from "effect"
import { Reactivity } from "effect/unstable/reactivity"

const url = process.env.DATABASE_URL
const name = new URL(url).pathname.slice(1)
const admin = new URL(url)
admin.pathname = "/postgres"

await Effect.runPromise(
  Effect.scoped(
    PgClient.make({ url: Redacted.make(admin.toString()) }).pipe(
      Effect.flatMap((sql) =>
        Effect.gen(function*() {
          const rows = yield* sql`SELECT 1 FROM pg_database WHERE datname = ${name}`
          if (rows.length === 0) yield* sql.unsafe(`CREATE DATABASE "${name.replace(/"/g, "")}"`)
        })
      )
    )
  ).pipe(Effect.provide(Reactivity.layer))
)
