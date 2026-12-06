import { Effect, Layer, Option } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Archive, AuthOptions, CurrentUser, isClosed, matchesFilter, NotFound, PublicNote, SharedBoard, type SavedView, WeekboardApi } from "@weekboard/domain"
import { AppConfig } from "../config"
import { ApiTokens } from "../repo/ApiTokens"
import { Notes } from "../repo/Notes"
import { RetroPoints } from "../repo/RetroPoints"
import { Rituals } from "../repo/Rituals"
import { Tasks } from "../repo/Tasks"
import { Users } from "../repo/Users"
import { Views } from "../repo/Views"

export const MeHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "me",
  Effect.fn(function*(handlers) {
    const users = yield* Users
    const me = Effect.gen(function*() {
      const user = yield* CurrentUser
      return yield* users.get(user.id).pipe(Effect.flatMap(Option.match({ onNone: () => Effect.die("user vanished"), onSome: Effect.succeed })))
    })
    return handlers
      .handle("get", () => me)
      .handle("settings", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => users.updateSettings(u.id, payload))))
  })
)

export const TasksHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "tasks",
  Effect.fn(function*(handlers) {
    const tasks = yield* Tasks
    return handlers
      .handle("list", () => CurrentUser.pipe(Effect.flatMap((u) => tasks.list(u.id))))
      .handle("history", ({ query }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.history(u.id, query.from, query.to))))
      .handle("events", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.events(u.id, params.id))))
      .handle("create", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.create(u.id, payload))))
      .handle("update", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.update(u.id, params.id, payload))))
      .handle("remove", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.remove(u.id, params.id))))
      .handle("rollover", ({ payload }) =>
        CurrentUser.pipe(Effect.flatMap((u) => tasks.rollover(u.id, payload.today)), Effect.map((rolled) => ({ rolled })))
      )
  })
)

export const NotesHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "notes",
  Effect.fn(function*(handlers) {
    const notes = yield* Notes
    const tasks = yield* Tasks
    return handlers
      .handle("list", () => CurrentUser.pipe(Effect.flatMap((u) => notes.list(u))))
      .handle("create", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => notes.create(u, payload))))
      .handle("update", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => notes.update(u, params.id, payload))))
      .handle("remove", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => notes.remove(u, params.id))))
      .handle("tasks", ({ params }) =>
        Effect.gen(function*() {
          const u = yield* CurrentUser
          const note = yield* notes.get(u, params.id)
          return yield* tasks.forNote(note.id, { redactNotes: !note.canEdit })
        })
      )
      .handle("share", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => notes.share(u, params.id, payload.email))))
      .handle("unshare", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => notes.unshare(u, params.id, payload.email))))
      .handle("publicLink", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => notes.setPublic(u, params.id, payload.enabled))))
  })
)

export const RitualsHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "rituals",
  Effect.fn(function*(handlers) {
    const rituals = yield* Rituals
    const points = yield* RetroPoints
    return handlers
      .handle("daily", ({ query }) => CurrentUser.pipe(Effect.flatMap((u) => rituals.daily(u.id, query.today))))
      .handle("retro", ({ query }) => CurrentUser.pipe(Effect.flatMap((u) => rituals.retro(u, query.today, query.note))))
      .handle("points", () => CurrentUser.pipe(Effect.flatMap((u) => points.list(u.id))))
      .handle("addPoint", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => points.create(u.id, payload))))
      .handle("removePoint", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => points.remove(u.id, params.id))))
  })
)

export const boardFor = (view: SavedView, redactNotes: boolean) =>
  Effect.gen(function*() {
    const tasks = yield* Tasks
    const all = yield* tasks.list(view.ownerId, { redactNotes })
    const visible = all.filter((t) => t.status !== "dropped" && matchesFilter(t, view.filter) && (!view.hideDone || !isClosed(t.status)))
    const ids = new Set(visible.map((t) => t.id))
    const deps = all.filter((t) => !ids.has(t.id) && visible.some((v) => v.deps.includes(t.id)) && !isClosed(t.status))
    return new SharedBoard({ view, tasks: [...visible, ...deps] })
  })

export const ViewsHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "views",
  Effect.fn(function*(handlers) {
    const views = yield* Views
    const tasks = yield* Tasks
    return handlers
      .handle("list", () => CurrentUser.pipe(Effect.flatMap((u) => views.list(u))))
      .handle("create", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => views.create(u, payload))))
      .handle("update", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => views.update(u, params.id, payload))))
      .handle("remove", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => views.remove(u, params.id))))
      .handle("board", ({ params }) =>
        Effect.gen(function*() {
          const u = yield* CurrentUser
          const view = yield* views.get(u, params.id)
          return yield* boardFor(view, !view.canEdit).pipe(Effect.provideService(Tasks, tasks))
        })
      )
      .handle("share", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => views.share(u, params.id, payload.email))))
      .handle("unshare", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => views.unshare(u, params.id, payload.email))))
      .handle("publicLink", ({ params, payload }) => CurrentUser.pipe(Effect.flatMap((u) => views.setPublic(u, params.id, payload.enabled))))
  })
)

export const ArchiveHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "archive",
  Effect.fn(function*(handlers) {
    const tasks = yield* Tasks
    const notes = yield* Notes
    return handlers
      .handle("list", () =>
        Effect.gen(function*() {
          const u = yield* CurrentUser
          const [t, n] = yield* Effect.all([tasks.archived(u.id), notes.archived(u)], { concurrency: 2 })
          return new Archive({ tasks: t, notes: n })
        })
      )
      .handle("restoreTask", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.restore(u.id, params.id))))
      .handle("purgeTask", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => tasks.purge(u.id, params.id))))
      .handle("restoreNote", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => notes.restore(u, params.id))))
      .handle("purgeNote", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => notes.purge(u, params.id))))
      .handle("empty", () =>
        CurrentUser.pipe(Effect.flatMap((u) => Effect.andThen(notes.purgeAll(u), tasks.purgeAll(u.id))))
      )
  })
)

export const TokensHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "tokens",
  Effect.fn(function*(handlers) {
    const tokens = yield* ApiTokens
    return handlers
      .handle("list", () => CurrentUser.pipe(Effect.flatMap((u) => tokens.list(u.id))))
      .handle("create", ({ payload }) => CurrentUser.pipe(Effect.flatMap((u) => tokens.create(u.id, payload.name))))
      .handle("revoke", ({ params }) => CurrentUser.pipe(Effect.flatMap((u) => tokens.revoke(u.id, params.id))))
  })
)

export const PublicHandlers = HttpApiBuilder.group(
  WeekboardApi,
  "public",
  Effect.fn(function*(handlers) {
    const views = yield* Views
    const notes = yield* Notes
    const tasks = yield* Tasks
    const config = yield* AppConfig
    return handlers
      .handle("note", ({ params }) =>
        Effect.gen(function*() {
          const note = yield* notes.byToken(params.token)
          const linked = yield* tasks.forNote(note.id, { redactNotes: true })
          return new PublicNote({ note, tasks: linked })
        })
      )
      .handle("board", ({ params }) =>
        views.byToken(params.token).pipe(
          Effect.flatMap((view) => boardFor(view, true)),
          Effect.provideService(Tasks, tasks)
        )
      )
      .handle("health", () => Effect.succeed({ ok: true, version: config.version }))
      .handle("auth", () =>
        Effect.succeed(
          new AuthOptions({
            password: config.passwordLogin,
            signup: config.signup,
            oidc: Option.getOrNull(Option.map(config.oidc, (o) => o.displayName))
          })
        )
      )
  })
)

export const ApiHandlers = Layer.mergeAll(MeHandlers, TasksHandlers, NotesHandlers, RitualsHandlers, ViewsHandlers, ArchiveHandlers, TokensHandlers, PublicHandlers)
export { NotFound }
