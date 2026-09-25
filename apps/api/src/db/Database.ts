import { NodeServices } from "@effect/platform-node"
import { PgClient, PgMigrator } from "@effect/sql-pg"
import { Effect, Layer, String as Str } from "effect"
import { AppConfig } from "../config"
import { migrations } from "./migrations"

const Client = Layer.unwrap(
  Effect.gen(function*() {
    const config = yield* AppConfig
    return PgClient.layer({
      url: config.databaseUrl,
      transformResultNames: Str.snakeToCamel,
      maxConnections: 10
    })
  })
)

const Migrations = PgMigrator.layer({
  loader: PgMigrator.fromRecord(migrations)
}).pipe(Layer.provide(NodeServices.layer))

export const DatabaseLive = Migrations.pipe(Layer.provideMerge(Client))
