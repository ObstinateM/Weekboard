import { Effect, Layer, ManagedRuntime, Predicate } from "effect"
import { FetchHttpClient } from "effect/unstable/http"
import { HttpApiClient } from "effect/unstable/httpapi"
import { WeekboardApi } from "@weekboard/domain"

type Client = HttpApiClient.ForApi<typeof WeekboardApi>

const runtime = ManagedRuntime.make(Layer.mergeAll(FetchHttpClient.layer))

const clientEffect = HttpApiClient.make(WeekboardApi, { baseUrl: window.location.origin })

export class ApiError extends Error {
  constructor(
    message: string,
    readonly tag: string
  ) {
    super(message)
  }
}

let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn
}

export const api = <A, E>(f: (client: Client) => Effect.Effect<A, E>): Promise<A> =>
  runtime.runPromise(
    clientEffect.pipe(
      Effect.flatMap(f),
      Effect.mapError((e: unknown) => {
        const tag = Predicate.hasProperty(e, "_tag") ? String(e._tag) : "Error"
        const message = Predicate.hasProperty(e, "message") && Predicate.isString(e.message) ? e.message : "Something went wrong"
        if (tag === "Unauthorized") onUnauthorized()
        return new ApiError(message, tag)
      })
    )
  )

export const logout = async () => {
  const r = await fetch("/auth/logout", { method: "POST" })
  const body = (await r.json().catch(() => ({ redirect: "/" }))) as { redirect?: string }
  window.location.href = body.redirect ?? "/"
}
