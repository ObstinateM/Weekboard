import { existsSync } from "node:fs"
import { createServer } from "node:http"
import { NodeHttpServer } from "@effect/platform-node"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerResponse, HttpStaticServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { WeekboardApi } from "@weekboard/domain"
import { AuthenticationLive, SessionAuthenticationLive } from "./auth/Authentication"
import { Oidc } from "./auth/Oidc"
import { AuthRoutes } from "./auth/routes"
import { Sessions } from "./auth/Sessions"
import { AppConfig } from "./config"
import { DatabaseLive } from "./db/Database"
import { ApiHandlers } from "./http/handlers"
import { McpRoutes } from "./mcp/Mcp"
import { ApiTokens } from "./repo/ApiTokens"
import { Notes } from "./repo/Notes"
import { RetroPoints } from "./repo/RetroPoints"
import { Rituals } from "./repo/Rituals"
import { Tasks } from "./repo/Tasks"
import { Users } from "./repo/Users"
import { Views } from "./repo/Views"

const Stores = Layer.mergeAll(Users.layer, Tasks.layer, Notes.layer, Views.layer, Sessions.layer, ApiTokens.layer, RetroPoints.layer)
const Repos = Layer.provideMerge(Rituals.layer, Stores)

const ApiRoutes = HttpApiBuilder.layer(WeekboardApi).pipe(
  Layer.provide(ApiHandlers),
  Layer.provide(AuthenticationLive),
  Layer.provide(SessionAuthenticationLive)
)

const Static = Layer.unwrap(
  Effect.gen(function*() {
    const config = yield* AppConfig
    if (!existsSync(config.staticDir)) {
      return HttpRouter.add("GET", "/", HttpServerResponse.text("weekboard api — run the web app with `pnpm dev`"))
    }
    return HttpStaticServer.layer({ root: config.staticDir, spa: true })
  })
)

const Routes = Layer.mergeAll(ApiRoutes, AuthRoutes, McpRoutes, Static).pipe(
  Layer.provide(Oidc.layer),
  Layer.provide(Repos)
)

const Server = Layer.unwrap(
  Effect.gen(function*() {
    const config = yield* AppConfig
    return HttpRouter.serve(Routes).pipe(
      Layer.provide(NodeHttpServer.layer(createServer, { port: config.port }))
    )
  })
)

export const ServerLive = Server.pipe(Layer.provide(DatabaseLive), Layer.provide(AppConfig.layer))
