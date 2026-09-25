import { PgClient } from "@effect/sql-pg"
import { Effect, Redacted } from "effect"
import { Reactivity } from "effect/unstable/reactivity"
import type { SqlClient } from "effect/unstable/sql"

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://weekboard:weekboard@localhost:5439/weekboard_test"

const withSql = <A>(url: string, f: (sql: SqlClient.SqlClient) => Effect.Effect<A, unknown>) =>
  Effect.runPromise(
    Effect.scoped(PgClient.make({ url: Redacted.make(url) }).pipe(Effect.flatMap(f))).pipe(Effect.provide(Reactivity.layer))
  )

export default async function setup() {
  const name = new URL(TEST_DATABASE_URL).pathname.slice(1)
  const admin = new URL(TEST_DATABASE_URL)
  admin.pathname = "/postgres"
  await withSql(admin.toString(), (sql) =>
    Effect.gen(function*() {
      const rows = yield* sql`SELECT 1 FROM pg_database WHERE datname = ${name}`
      if (rows.length === 0) yield* sql.unsafe(`CREATE DATABASE "${name.replace(/"/g, "")}"`)
    })
  )
  await withSql(TEST_DATABASE_URL, (sql) =>
    Effect.gen(function*() {
      yield* sql`DROP SCHEMA public CASCADE`
      yield* sql`CREATE SCHEMA public`
    })
  )
}
