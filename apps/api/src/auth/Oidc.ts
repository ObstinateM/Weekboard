import { createHash, randomBytes } from "node:crypto"
import { Context, Effect, Layer, Option, Redacted, Schema } from "effect"
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/unstable/http"
import { SqlClient } from "effect/unstable/sql"
import { createRemoteJWKSet, jwtVerify } from "jose"
import { AppConfig } from "../config"
import { type Row, str } from "../repo/rows"

class Discovery extends Schema.Class<Discovery>("Discovery")({
  issuer: Schema.String,
  authorization_endpoint: Schema.String,
  token_endpoint: Schema.String,
  jwks_uri: Schema.String,
  end_session_endpoint: Schema.optional(Schema.String)
}) {}

class TokenResponse extends Schema.Class<TokenResponse>("TokenResponse")({
  id_token: Schema.String
}) {}

export class OidcError extends Schema.TaggedError<OidcError>()("OidcError", {
  message: Schema.String,
  cause: Schema.optional(Schema.Defect())
}) {}

export interface Identity {
  readonly sub: string
  readonly email: string
  readonly name: string
}

const b64url = (buf: Buffer) => buf.toString("base64url")

export class Oidc extends Context.Service<Oidc, {
  readonly enabled: boolean
  authorizeUrl(returnTo: string): Effect.Effect<string, OidcError>
  callback(params: { code: string; state: string }): Effect.Effect<{ identity: Identity; returnTo: string }, OidcError>
  logoutUrl(): Effect.Effect<Option.Option<string>>
}>()("weekboard/Oidc") {
  static readonly layer = Layer.effect(
    Oidc,
    Effect.gen(function*() {
      const config = yield* AppConfig
      const sql = yield* SqlClient.SqlClient
      const http = (yield* HttpClient.HttpClient).pipe(HttpClient.filterStatusOk)
      const redirectUri = `${config.publicUrl}/auth/callback`

      if (Option.isNone(config.oidc)) {
        const disabled = new OidcError({ message: "OIDC is not configured" })
        return Oidc.of({
          enabled: false,
          authorizeUrl: () => Effect.fail(disabled),
          callback: () => Effect.fail(disabled),
          logoutUrl: () => Effect.succeedNone
        })
      }
      const oidc = config.oidc.value

      const discovery = yield* Effect.cachedWithTTL(
        http.get(`${oidc.issuer}.well-known/openid-configuration`).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Discovery)),
          Effect.mapError((cause) => new OidcError({ message: "Could not reach the identity provider", cause }))
        ),
        "1 hour"
      )

      const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>()
      const jwksFor = (uri: string) => {
        let set = jwks.get(uri)
        if (!set) {
          set = createRemoteJWKSet(new URL(uri))
          jwks.set(uri, set)
        }
        return set
      }

      const authorizeUrl = Effect.fn("Oidc.authorizeUrl")(function*(returnTo: string) {
        const d = yield* discovery
        const state = b64url(randomBytes(24))
        const verifier = b64url(randomBytes(32))
        const nonce = b64url(randomBytes(24))
        const challenge = b64url(createHash("sha256").update(verifier).digest())
        yield* sql`DELETE FROM auth_states WHERE created_at < now() - interval '15 minutes'`.pipe(Effect.orDie)
        yield* sql`INSERT INTO auth_states (state, verifier, nonce, return_to) VALUES (${state}, ${verifier}, ${nonce}, ${returnTo})`.pipe(
          Effect.orDie
        )
        const url = new URL(d.authorization_endpoint)
        url.search = new URLSearchParams({
          response_type: "code",
          client_id: oidc.clientId,
          redirect_uri: redirectUri,
          scope: "openid profile email",
          state,
          nonce,
          code_challenge: challenge,
          code_challenge_method: "S256"
        }).toString()
        return url.toString()
      })

      const callback = Effect.fn("Oidc.callback")(function*(params: { code: string; state: string }) {
        const rows = yield* sql<Row>`
          DELETE FROM auth_states WHERE state = ${params.state} AND created_at > now() - interval '15 minutes'
          RETURNING verifier, nonce, return_to`.pipe(Effect.orDie)
        const saved = rows[0]
        if (!saved) return yield* new OidcError({ message: "This sign-in link expired. Start again." })
        const d = yield* discovery
        const token = yield* HttpClientRequest.post(d.token_endpoint).pipe(
          HttpClientRequest.acceptJson,
          HttpClientRequest.bodyUrlParams({
            grant_type: "authorization_code",
            code: params.code,
            redirect_uri: redirectUri,
            code_verifier: str(saved.verifier),
            client_id: oidc.clientId,
            client_secret: Redacted.value(oidc.clientSecret)
          }),
          http.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(TokenResponse)),
          Effect.mapError((cause) => new OidcError({ message: "The identity provider refused the sign-in", cause }))
        )
        const { payload } = yield* Effect.tryPromise({
          try: () => jwtVerify(token.id_token, jwksFor(d.jwks_uri), { issuer: d.issuer, audience: oidc.clientId }),
          catch: (cause) => new OidcError({ message: "The identity token did not verify", cause })
        })
        if (payload.nonce !== str(saved.nonce)) return yield* new OidcError({ message: "The identity token did not match this sign-in" })
        const email = typeof payload.email === "string" ? payload.email : ""
        const name =
          (typeof payload.name === "string" && payload.name) ||
          (typeof payload.preferred_username === "string" && payload.preferred_username) ||
          email.split("@")[0] ||
          "someone"
        if (!payload.sub) return yield* new OidcError({ message: "The identity token has no subject" })
        return { identity: { sub: payload.sub, email, name }, returnTo: str(saved.returnTo) }
      })

      const logoutUrl = () =>
        discovery.pipe(
          Effect.map((d) => Option.fromNullishOr(d.end_session_endpoint)),
          Effect.orElseSucceed(() => Option.none<string>())
        )

      return Oidc.of({ enabled: true, authorizeUrl, callback, logoutUrl })
    })
  ).pipe(Layer.provide(FetchHttpClient.layer))
}
