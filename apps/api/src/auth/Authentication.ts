import { Effect, Layer, Option, Redacted } from "effect"
import { Authentication, CurrentUser, Unauthorized } from "@weekboard/domain"
import { Sessions } from "./Sessions"

export const AuthenticationLive = Layer.effect(
  Authentication,
  Effect.gen(function*() {
    const sessions = yield* Sessions
    return Authentication.of({
      session: Effect.fn(function*(httpEffect, { credential }) {
        const user = yield* sessions.lookup(Redacted.value(credential))
        if (Option.isNone(user)) return yield* new Unauthorized({ message: "Sign in to continue" })
        return yield* Effect.provideService(httpEffect, CurrentUser, user.value)
      })
    })
  })
)
