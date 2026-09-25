import { Duration, Effect, Layer, Option, Schema } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/unstable/http"
import { SESSION_COOKIE } from "@weekboard/domain"
import { AppConfig } from "../config"
import { Users } from "../repo/Users"
import { Oidc } from "./Oidc"
import { burnVerify, hashPassword, RateLimiter, verifyPassword } from "./Passwords"
import { SESSION_DAYS, Sessions } from "./Sessions"

const safeReturn = (value: string | undefined | null) => (value && value.startsWith("/") && !value.startsWith("//") ? value : "/")

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const page = (title: string, message: string) =>
  HttpServerResponse.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${escapeHtml(title)}</title><body style="background:#0b0d0c;color:#d7ded9;font:16px ui-monospace,monospace;display:grid;place-items:center;height:100vh;margin:0">
<div><p style="color:#f07a6e">! ${escapeHtml(title)}</p><p>${escapeHtml(message)}</p><p><a style="color:#8be9a8" href="/">$ back to sign in</a></p></div>`)

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const Credentials = Schema.Struct({ email: Schema.String, password: Schema.String })
const Signup = Schema.Struct({ email: Schema.String, password: Schema.String, name: Schema.optional(Schema.String) })

const fail = (status: number, message: string) => HttpServerResponse.json({ message }, { status }).pipe(Effect.orDie)

export const AuthRoutes = Layer.unwrap(
  Effect.gen(function*() {
    const config = yield* AppConfig
    const oidc = yield* Oidc
    const sessions = yield* Sessions
    const users = yield* Users
    const byEmail = new RateLimiter(10, 15 * 60_000)
    const byAddress = new RateLimiter(50, 15 * 60_000)

    const withSession = (response: HttpServerResponse.HttpServerResponse, token: string) =>
      HttpServerResponse.setCookie(response, SESSION_COOKIE, token, {
        httpOnly: true,
        secure: config.secureCookies,
        sameSite: "lax",
        path: "/",
        maxAge: Duration.days(SESSION_DAYS)
      }).pipe(Effect.orDie)

    const signedIn = Effect.fn("signedIn")(function*(userId: string) {
      const token = yield* sessions.create(userId)
      return yield* withSession(yield* HttpServerResponse.json({ ok: true }).pipe(Effect.orDie), token)
    })

    const address = (req: HttpServerRequest.HttpServerRequest) =>
      Option.getOrElse(req.remoteAddress, () => "unknown")

    const login = Effect.gen(function*() {
      const req = yield* HttpServerRequest.HttpServerRequest
      const url = new URL(req.url, config.publicUrl)
      const returnTo = safeReturn(url.searchParams.get("return"))
      if (!oidc.enabled) return HttpServerResponse.redirect(returnTo)
      return yield* oidc.authorizeUrl(returnTo).pipe(
        Effect.map((to) => HttpServerResponse.redirect(to)),
        Effect.catchTag("OidcError", (e) => Effect.succeed(page("sign-in unavailable", e.message)))
      )
    })

    const callback = Effect.gen(function*() {
      const req = yield* HttpServerRequest.HttpServerRequest
      const url = new URL(req.url, config.publicUrl)
      const code = url.searchParams.get("code")
      const state = url.searchParams.get("state")
      if (!code || !state) return page("sign-in failed", url.searchParams.get("error_description") ?? "The identity provider sent no code.")
      return yield* oidc.callback({ code, state }).pipe(
        Effect.flatMap(({ identity, returnTo }) =>
          Effect.gen(function*() {
            const user = yield* users.upsert(identity)
            const token = yield* sessions.create(user.id)
            return yield* withSession(HttpServerResponse.redirect(safeReturn(returnTo)), token)
          })
        ),
        Effect.catchTag("OidcError", (e) => Effect.logWarning("oidc callback failed", e.cause).pipe(Effect.as(page("sign-in failed", e.message))))
      )
    })

    const passwordLogin = Effect.gen(function*() {
      if (!config.passwordLogin) return yield* fail(404, "Password sign-in is turned off")
      const req = yield* HttpServerRequest.HttpServerRequest
      const body = yield* HttpServerRequest.schemaBodyJson(Credentials).pipe(Effect.option)
      if (Option.isNone(body)) return yield* fail(400, "Send an email and a password")
      const email = body.value.email.trim().toLowerCase()
      const ip = address(req)
      if (byEmail.blocked(email) || byAddress.blocked(ip)) return yield* fail(429, "Too many attempts. Wait a few minutes and try again.")
      const user = yield* users.findLocal(email)
      const ok = Option.isSome(user)
        ? yield* verifyPassword(body.value.password, user.value.passwordHash)
        : yield* burnVerify(body.value.password).pipe(Effect.as(false))
      if (!ok || Option.isNone(user)) {
        byEmail.hit(email)
        byAddress.hit(ip)
        return yield* fail(401, "Wrong email or password")
      }
      byEmail.clear(email)
      return yield* signedIn(user.value.id)
    })

    const passwordSignup = Effect.gen(function*() {
      if (!config.signup) return yield* fail(403, "Sign-up is closed on this server")
      const req = yield* HttpServerRequest.HttpServerRequest
      const ip = address(req)
      if (byAddress.blocked(ip)) return yield* fail(429, "Too many attempts. Wait a few minutes and try again.")
      byAddress.hit(ip)
      const body = yield* HttpServerRequest.schemaBodyJson(Signup).pipe(Effect.option)
      if (Option.isNone(body)) return yield* fail(400, "Send an email and a password")
      const email = body.value.email.trim().toLowerCase()
      if (!EMAIL.test(email)) return yield* fail(400, "That is not an email address")
      if (body.value.password.length < 10) return yield* fail(400, "Use at least 10 characters for the password")
      if (body.value.password.length > 512) return yield* fail(400, "That password is too long")
      const name = body.value.name?.trim() || email.split("@")[0]!
      const passwordHash = yield* hashPassword(body.value.password)
      const user = yield* users.createLocal({ email, name: name.slice(0, 80), passwordHash })
      if (Option.isNone(user)) return yield* fail(409, "An account with this email already exists")
      return yield* signedIn(user.value.id)
    })

    const logout = Effect.gen(function*() {
      const req = yield* HttpServerRequest.HttpServerRequest
      const token = req.cookies[SESSION_COOKIE]
      if (token) yield* sessions.revoke(token)
      const end = yield* oidc.logoutUrl()
      const response = yield* HttpServerResponse.json({ redirect: Option.getOrElse(end, () => "/") }).pipe(Effect.orDie)
      return yield* HttpServerResponse.expireCookie(response, SESSION_COOKIE, { path: "/" }).pipe(Effect.orDie)
    })

    return HttpRouter.addAll([
      HttpRouter.route("GET", "/auth/login", login),
      HttpRouter.route("GET", "/auth/callback", callback),
      HttpRouter.route("POST", "/auth/password/login", passwordLogin),
      HttpRouter.route("POST", "/auth/password/signup", passwordSignup),
      HttpRouter.route("POST", "/auth/logout", logout)
    ])
  })
)
