import { Effect, Layer, Option, Redacted } from "effect"
import { Authentication, CurrentUser, SessionAuthentication, Unauthorized } from "@weekboard/domain"
import { ApiTokens } from "../repo/ApiTokens"
import { Sessions, type SessionUser } from "./Sessions"

const asUser = <A, E, R>(user: Option.Option<SessionUser>, httpEffect: Effect.Effect<A, E, R>, message: string) =>
  Option.isNone(user)
    ? Effect.fail(new Unauthorized({ message }))
    : Effect.provideService(httpEffect, CurrentUser, user.value)

export const AuthenticationLive = Layer.effect(
  Authentication,
  Effect.gen(function*() {
    const sessions = yield* Sessions
    const tokens = yield* ApiTokens
    return Authentication.of({
      session: Effect.fn(function*(httpEffect, { credential }) {
        const user = yield* sessions.lookup(Redacted.value(credential))
        return yield* asUser(user, httpEffect, "Sign in to continue")
      }),
      bearer: Effect.fn(function*(httpEffect, { credential }) {
        const user = yield* tokens.lookup(Redacted.value(credential))
        return yield* asUser(user, httpEffect, "That API token is not valid. Create a new one in weekboard: account menu, API tokens.")
      })
    })
  })
)

export const SessionAuthenticationLive = Layer.effect(
  SessionAuthentication,
  Effect.gen(function*() {
    const sessions = yield* Sessions
    return SessionAuthentication.of({
      session: Effect.fn(function*(httpEffect, { credential }) {
        const user = yield* sessions.lookup(Redacted.value(credential))
        return yield* asUser(user, httpEffect, "Managing API tokens needs a browser session: sign in to weekboard")
      })
    })
  })
)
