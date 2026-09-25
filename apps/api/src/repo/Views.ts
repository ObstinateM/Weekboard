import { Context, Effect, Layer } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { Forbidden, type GroupBy, Invalid, NotFound, SavedView, type ViewCreate, type ViewUpdate } from "@weekboard/domain"
import { newToken, type Viewer } from "./Notes"
import { type Row, str, strOrNull, toShares } from "./rows"
import { isUuid } from "./Tasks"

const VIEW_COLUMNS = `
  v.id::text AS id, v.user_id::text AS owner_id, u.name AS owner_name, v.name, v.group_by, v.filter,
  v.hide_done, v.blockers_only, v.public_token,
  (SELECT COALESCE(json_agg(json_build_object('email', s.email, 'name', (SELECT su.name FROM users su WHERE lower(su.email) = lower(s.email) LIMIT 1)) ORDER BY s.email)::text, '[]')
     FROM view_shares s WHERE s.view_id = v.id) AS shares`

const toView = (r: Row, viewerId: string | null) => {
  const own = viewerId === str(r.ownerId)
  return new SavedView({
    id: str(r.id),
    ownerId: str(r.ownerId),
    ownerName: str(r.ownerName),
    name: str(r.name),
    groupBy: str(r.groupBy) as GroupBy,
    filter: str(r.filter),
    hideDone: Boolean(r.hideDone),
    blockersOnly: Boolean(r.blockersOnly),
    publicToken: own ? strOrNull(r.publicToken) : null,
    shares: own ? toShares(r.shares) : [],
    canEdit: own
  })
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class Views extends Context.Service<Views, {
  list(viewer: Viewer): Effect.Effect<ReadonlyArray<SavedView>>
  get(viewer: Viewer, id: string): Effect.Effect<SavedView, NotFound>
  create(viewer: Viewer, input: ViewCreate): Effect.Effect<SavedView>
  update(viewer: Viewer, id: string, patch: ViewUpdate): Effect.Effect<SavedView, NotFound | Forbidden>
  remove(viewer: Viewer, id: string): Effect.Effect<void, NotFound | Forbidden>
  share(viewer: Viewer, id: string, email: string): Effect.Effect<SavedView, NotFound | Forbidden | Invalid>
  unshare(viewer: Viewer, id: string, email: string): Effect.Effect<SavedView, NotFound | Forbidden>
  setPublic(viewer: Viewer, id: string, enabled: boolean): Effect.Effect<SavedView, NotFound | Forbidden>
  byToken(token: string): Effect.Effect<SavedView, NotFound>
}>()("weekboard/Views") {
  static readonly layer = Layer.effect(
    Views,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const cols = sql.literal(VIEW_COLUMNS)

      const list = Effect.fn("Views.list")(function*(viewer: Viewer) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM views v JOIN users u ON u.id = v.user_id
          WHERE v.user_id = ${viewer.id}::uuid
             OR EXISTS (SELECT 1 FROM view_shares s WHERE s.view_id = v.id AND lower(s.email) = lower(${viewer.email}))
          ORDER BY (v.user_id = ${viewer.id}::uuid) DESC, v.created_at`
        return rows.map((r) => toView(r, viewer.id))
      }, Effect.orDie)

      const get = Effect.fn("Views.get")(function*(viewer: Viewer, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such view" })
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM views v JOIN users u ON u.id = v.user_id
          WHERE v.id = ${id}::uuid AND (
            v.user_id = ${viewer.id}::uuid
            OR EXISTS (SELECT 1 FROM view_shares s WHERE s.view_id = v.id AND lower(s.email) = lower(${viewer.email}))
          )`.pipe(Effect.orDie)
        const row = rows[0]
        if (!row) return yield* new NotFound({ message: "No such view" })
        return toView(row, viewer.id)
      })

      const owned = Effect.fn("Views.owned")(function*(viewer: Viewer, id: string) {
        const view = yield* get(viewer, id)
        if (!view.canEdit) return yield* new Forbidden({ message: "Only the owner can change this view" })
        return view
      })

      const create = Effect.fn("Views.create")(function*(viewer: Viewer, input: ViewCreate) {
        const rows = yield* sql<Row>`
          INSERT INTO views (user_id, name, group_by, filter, hide_done, blockers_only)
          VALUES (${viewer.id}::uuid, ${input.name.trim()}, ${input.groupBy}, ${input.filter}, ${input.hideDone}, ${input.blockersOnly})
          RETURNING id::text AS id`
        return yield* get(viewer, String(rows[0]!.id))
      }, Effect.catchTag(["SqlError", "NotFound"], Effect.die))

      const update = Effect.fn("Views.update")(function*(viewer: Viewer, id: string, patch: ViewUpdate) {
        const v = yield* owned(viewer, id)
        yield* sql`
          UPDATE views SET name = ${patch.name?.trim() ?? v.name}, group_by = ${patch.groupBy ?? v.groupBy},
            filter = ${patch.filter ?? v.filter}, hide_done = ${patch.hideDone ?? v.hideDone},
            blockers_only = ${patch.blockersOnly ?? v.blockersOnly}
          WHERE id = ${id}::uuid`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const remove = Effect.fn("Views.remove")(function*(viewer: Viewer, id: string) {
        yield* owned(viewer, id)
        yield* sql`DELETE FROM views WHERE id = ${id}::uuid`.pipe(Effect.orDie)
      })

      const share = Effect.fn("Views.share")(function*(viewer: Viewer, id: string, email: string) {
        yield* owned(viewer, id)
        const clean = email.trim().toLowerCase()
        if (!EMAIL.test(clean)) return yield* new Invalid({ message: "That is not an email address" })
        if (clean === viewer.email.toLowerCase()) return yield* new Invalid({ message: "You already own this view" })
        yield* sql`INSERT INTO view_shares (view_id, email) VALUES (${id}::uuid, ${clean}) ON CONFLICT DO NOTHING`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const unshare = Effect.fn("Views.unshare")(function*(viewer: Viewer, id: string, email: string) {
        yield* owned(viewer, id)
        yield* sql`DELETE FROM view_shares WHERE view_id = ${id}::uuid AND lower(email) = lower(${email})`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const setPublic = Effect.fn("Views.setPublic")(function*(viewer: Viewer, id: string, enabled: boolean) {
        const v = yield* owned(viewer, id)
        const token = enabled ? (v.publicToken ?? newToken()) : null
        yield* sql`UPDATE views SET public_token = ${token} WHERE id = ${id}::uuid`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const byToken = Effect.fn("Views.byToken")(function*(token: string) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM views v JOIN users u ON u.id = v.user_id WHERE v.public_token = ${token}`.pipe(Effect.orDie)
        const row = rows[0]
        if (!row || !token) return yield* new NotFound({ message: "This link is off or never existed" })
        return toView(row, null)
      })

      return Views.of({ list, get, create, update, remove, share, unshare, setPublic, byToken })
    })
  )
}
