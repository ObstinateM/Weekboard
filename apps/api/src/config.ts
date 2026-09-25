import { Config, Context, Effect, Layer, Option, Redacted } from "effect"

export interface OidcSettings {
  readonly issuer: string
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted
  readonly displayName: string
}

export class AppConfig extends Context.Service<AppConfig, {
  readonly port: number
  readonly publicUrl: string
  readonly databaseUrl: Redacted.Redacted
  readonly staticDir: string
  readonly version: string
  readonly oidc: Option.Option<OidcSettings>
  readonly passwordLogin: boolean
  readonly signup: boolean
  readonly secureCookies: boolean
}>()("weekboard/AppConfig") {
  static readonly layer = Layer.effect(
    AppConfig,
    Effect.gen(function*() {
      const port = yield* Config.Port("PORT").pipe(Config.withDefault(3000))
      const publicUrl = (yield* Config.String("PUBLIC_URL").pipe(Config.withDefault("http://localhost:3000"))).replace(/\/$/, "")
      const databaseUrl = yield* Config.Redacted("DATABASE_URL")
      const staticDir = yield* Config.String("STATIC_DIR").pipe(Config.withDefault("public"))
      const version = yield* Config.String("APP_VERSION").pipe(Config.withDefault("dev"))
      const issuer = yield* Config.option(Config.String("OIDC_ISSUER"))
      const clientId = yield* Config.option(Config.String("OIDC_CLIENT_ID"))
      const clientSecret = yield* Config.option(Config.Redacted("OIDC_CLIENT_SECRET"))
      const displayName = yield* Config.String("OIDC_DISPLAY_NAME").pipe(Config.withDefault("single sign-on"))
      const passwordLogin = yield* Config.Boolean("PASSWORD_LOGIN").pipe(Config.withDefault(true))
      const signup = yield* Config.Boolean("SIGNUP").pipe(Config.withDefault(true))
      const oidc = Option.all({ issuer, clientId, clientSecret }).pipe(
        Option.map((o) => ({ ...o, displayName, issuer: o.issuer.endsWith("/") ? o.issuer : `${o.issuer}/` }))
      )
      if (Option.isNone(oidc) && !passwordLogin) {
        return yield* Effect.die(new Error("No way to sign in: set PASSWORD_LOGIN=true, or OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET"))
      }
      return AppConfig.of({
        port,
        publicUrl,
        databaseUrl,
        staticDir,
        version,
        oidc,
        passwordLogin,
        signup: passwordLogin && signup,
        secureCookies: publicUrl.startsWith("https://")
      })
    })
  )
}
