import { randomBytes } from "node:crypto"
import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/sql"
import { type Area, Forbidden, Invalid, Note, type NoteCreate, type NoteKind, NotFound, type NoteUpdate, parseLine, parseNote, type TaskStatus } from "@weekboard/domain"
import { AppConfig, todayIn } from "../config"
import { json, type Row, str, strOrNull, toShares } from "./rows"
import { logStatusChanges, type StatusChange } from "./statusEvents"
import { isUuid } from "./Tasks"

export interface Viewer {
  readonly id: string
  readonly email: string
}

export const NOTE_COLUMNS = `
  n.id::text AS id, n.user_id::text AS owner_id, u.name AS owner_name, n.title, n.area, n.kind, n.date::text AS date, n.time, n.text,
  n.tags::text AS tags, n.people::text AS people, n.public_token, to_json(n.archived_at)#>>'{}' AS archived_at,
  to_json(n.created_at)#>>'{}' AS created_at, to_json(n.updated_at)#>>'{}' AS updated_at,
  (SELECT COALESCE(json_agg(json_build_object('email', s.email, 'name', (SELECT su.name FROM users su WHERE lower(su.email) = lower(s.email) LIMIT 1)) ORDER BY s.email)::text, '[]')
     FROM note_shares s WHERE s.note_id = n.id) AS shares`

const toNote = (r: Row, viewerId: string | null) =>
  new Note({
    id: str(r.id),
    ownerId: str(r.ownerId),
    ownerName: str(r.ownerName),
    title: str(r.title),
    area: str(r.area) as Area,
    kind: str(r.kind) as NoteKind,
    date: str(r.date),
    time: str(r.time),
    text: str(r.text),
    tags: json<Array<string>>(r.tags, []),
    people: json<Array<string>>(r.people, []),
    publicToken: viewerId === str(r.ownerId) ? strOrNull(r.publicToken) : null,
    shares: viewerId === str(r.ownerId) ? toShares(r.shares) : [],
    canEdit: viewerId === str(r.ownerId),
    archivedAt: strOrNull(r.archivedAt),
    createdAt: str(r.createdAt),
    updatedAt: str(r.updatedAt)
  })

export const newToken = () => randomBytes(18).toString("base64url")
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export class Notes extends Context.Service<Notes, {
  list(viewer: Viewer): Effect.Effect<ReadonlyArray<Note>>
  get(viewer: Viewer, id: string): Effect.Effect<Note, NotFound>
  create(viewer: Viewer, input: NoteCreate): Effect.Effect<Note>
  update(viewer: Viewer, id: string, patch: NoteUpdate): Effect.Effect<Note, NotFound | Forbidden | Invalid>
  remove(viewer: Viewer, id: string): Effect.Effect<void, NotFound | Forbidden>
  share(viewer: Viewer, id: string, email: string): Effect.Effect<Note, NotFound | Forbidden | Invalid>
  unshare(viewer: Viewer, id: string, email: string): Effect.Effect<Note, NotFound | Forbidden>
  setPublic(viewer: Viewer, id: string, enabled: boolean): Effect.Effect<Note, NotFound | Forbidden>
  byToken(token: string): Effect.Effect<Note, NotFound>
  archived(viewer: Viewer): Effect.Effect<ReadonlyArray<Note>>
  restore(viewer: Viewer, id: string): Effect.Effect<Note, NotFound>
  purge(viewer: Viewer, id: string): Effect.Effect<void, NotFound>
  purgeAll(viewer: Viewer): Effect.Effect<void>
}>()("weekboard/Notes") {
  static readonly layer = Layer.effect(
    Notes,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const config = yield* AppConfig
      const serverToday = todayIn(config.timeZone)
      const cols = sql.literal(NOTE_COLUMNS)

      const list = Effect.fn("Notes.list")(function*(viewer: Viewer) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM notes n JOIN users u ON u.id = n.user_id
          WHERE n.archived_at IS NULL AND (
            n.user_id = ${viewer.id}::uuid
            OR EXISTS (SELECT 1 FROM note_shares s WHERE s.note_id = n.id AND lower(s.email) = lower(${viewer.email}))
          )
          ORDER BY n.date DESC, n.time DESC, n.created_at DESC`
        return rows.map((r) => toNote(r, viewer.id))
      }, Effect.orDie)

      const get = Effect.fn("Notes.get")(function*(viewer: Viewer, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such note" })
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM notes n JOIN users u ON u.id = n.user_id
          WHERE n.id = ${id}::uuid AND n.archived_at IS NULL AND (
            n.user_id = ${viewer.id}::uuid
            OR EXISTS (SELECT 1 FROM note_shares s WHERE s.note_id = n.id AND lower(s.email) = lower(${viewer.email}))
          )`.pipe(Effect.orDie)
        const row = rows[0]
        if (!row) return yield* new NotFound({ message: "No such note" })
        return toNote(row, viewer.id)
      })

      const owned = Effect.fn("Notes.owned")(function*(viewer: Viewer, id: string) {
        const note = yield* get(viewer, id)
        if (!note.canEdit) return yield* new Forbidden({ message: "Only the owner can change this note" })
        return note
      })

      // Tasks from "> " lines take the note's tags and area unless the line names its own.
      const syncActions = Effect.fn("Notes.syncActions")(function*(userId: string, noteId: string, text: string, date: string, noteTags: ReadonlyArray<string>, noteArea: Area) {
        const { actions } = parseNote(text, date)
        const existing = yield* sql<Row>`
          SELECT id::text AS id, source_index, source_raw, status, notes,
            EXISTS (SELECT 1 FROM task_deps d WHERE d.depends_on = tasks.id) AS has_dependents
          FROM tasks WHERE source_note_id = ${noteId}::uuid AND source_index IS NOT NULL`
        const byIndex = new Map(existing.map((r) => [Number(r.sourceIndex), r]))
        const changes: Array<StatusChange> = []
        for (const [index, raw] of actions.entries()) {
          const p = parseLine(raw, date)
          const tags = p.tags.length > 0 ? p.tags : noteTags
          const row = byIndex.get(index)
          if (!row) {
            const created = yield* sql<Row>`
              INSERT INTO tasks (user_id, title, status, area, day, tags, people, source_note_id, source_index, source_raw)
              VALUES (${userId}::uuid, ${p.title}, ${p.status ?? "todo"}, ${p.area ?? noteArea}, ${p.day ?? null}::date,
                ${JSON.stringify(tags)}::jsonb, ${JSON.stringify(p.people)}::jsonb, ${noteId}::uuid, ${index}, ${raw})
              RETURNING id::text AS id`
            changes.push({ taskId: String(created[0]!.id), from: null, to: p.status ?? "todo" })
          } else if (str(row.sourceRaw) !== raw) {
            if (p.status !== undefined) changes.push({ taskId: str(row.id), from: str(row.status) as TaskStatus, to: p.status })
            yield* sql`
              UPDATE tasks SET title = ${p.title}, tags = ${JSON.stringify(tags)}::jsonb, people = ${JSON.stringify(p.people)}::jsonb,
                area = COALESCE(${p.area ?? null}::text, area),
                day = CASE WHEN ${p.day !== undefined}::boolean THEN ${p.day ?? null}::date ELSE day END,
                status = COALESCE(${p.status ?? null}::text, status),
                source_raw = ${raw}, updated_at = now()
              WHERE id = ${str(row.id)}::uuid`
          }
        }
        for (const row of existing) {
          if (Number(row.sourceIndex) < actions.length) continue
          const untouched = str(row.status) === "todo" && !str(row.notes) && !row.hasDependents
          if (untouched) yield* sql`DELETE FROM tasks WHERE id = ${str(row.id)}::uuid`
          else yield* sql`UPDATE tasks SET source_index = NULL WHERE id = ${str(row.id)}::uuid`
        }
        yield* logStatusChanges(sql, userId, yield* serverToday, changes)
      })

      const create = Effect.fn("Notes.create")(function*(viewer: Viewer, input: NoteCreate) {
        const text = input.text ?? ""
        const parsed = parseNote(text, input.date)
        const kind = input.kind ?? "meeting"
        // A retro is always work.
        const area = kind === "retro" ? "work" : input.area ?? null
        const rows = yield* sql<Row>`
          INSERT INTO notes (user_id, title, area, kind, date, time, text, tags, people)
          VALUES (${viewer.id}::uuid, ${input.title ?? ""},
            COALESCE(${area}::text, (SELECT default_area FROM users WHERE id = ${viewer.id}::uuid)), ${kind},
            ${input.date}::date, ${input.time}, ${text},
            ${JSON.stringify(parsed.tags)}::jsonb, ${JSON.stringify(parsed.people)}::jsonb)
          RETURNING id::text AS id, area`
        const id = String(rows[0]!.id)
        if (text) yield* syncActions(viewer.id, id, text, input.date, parsed.tags, str(rows[0]!.area) as Area)
        return yield* get(viewer, id)
      }, Effect.catchTag(["SqlError", "NotFound"], Effect.die))

      const update = Effect.fn("Notes.update")(function*(viewer: Viewer, id: string, patch: NoteUpdate) {
        const note = yield* owned(viewer, id)
        const text = patch.text ?? note.text
        const date = patch.date ?? note.date
        const kind = patch.kind ?? note.kind
        if (kind === "retro" && patch.area === "personal") return yield* new Invalid({ message: "A retro is always work" })
        // Turning a note into a retro moves it, and the tasks of its lines, to work.
        const area = kind === "retro" ? "work" : patch.area ?? note.area
        const parsed = parseNote(text, date)
        yield* sql`
          UPDATE notes SET title = ${patch.title ?? note.title}, area = ${area}, kind = ${kind}, date = ${date}::date, time = ${patch.time ?? note.time},
            text = ${text}, tags = ${JSON.stringify(parsed.tags)}::jsonb, people = ${JSON.stringify(parsed.people)}::jsonb,
            updated_at = now()
          WHERE id = ${id}::uuid`.pipe(Effect.orDie)
        if (area !== note.area) {
          // The tasks still tied to a line follow the note, except those whose line names an area.
          const linked = yield* sql<Row>`
            SELECT id::text AS id, source_raw FROM tasks WHERE source_note_id = ${id}::uuid AND source_index IS NOT NULL`.pipe(Effect.orDie)
          const follow = linked.filter((r) => parseLine(str(r.sourceRaw), date).area === undefined).map((r) => str(r.id))
          if (follow.length > 0) yield* sql`UPDATE tasks SET area = ${area}, updated_at = now() WHERE id IN ${sql.in(follow)}`.pipe(Effect.orDie)
        }
        if (patch.text !== undefined || patch.date !== undefined) {
          yield* sql.withTransaction(syncActions(viewer.id, id, text, date, parsed.tags, area)).pipe(Effect.orDie)
        }
        return yield* get(viewer, id)
      })

      const remove = Effect.fn("Notes.remove")(function*(viewer: Viewer, id: string) {
        yield* owned(viewer, id)
        yield* sql.withTransaction(
          Effect.gen(function*() {
            yield* sql`UPDATE notes SET archived_at = now() WHERE id = ${id}::uuid`
            yield* sql`
              UPDATE tasks SET archived_at = now()
              WHERE source_note_id = ${id}::uuid AND archived_at IS NULL AND status = 'todo' AND notes = ''
                AND NOT EXISTS (SELECT 1 FROM task_deps d JOIN tasks x ON x.id = d.task_id WHERE d.depends_on = tasks.id AND x.archived_at IS NULL)`
          })
        ).pipe(Effect.orDie)
      })

      const archived = Effect.fn("Notes.archived")(function*(viewer: Viewer) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM notes n JOIN users u ON u.id = n.user_id
          WHERE n.user_id = ${viewer.id}::uuid AND n.archived_at IS NOT NULL
          ORDER BY n.archived_at DESC`
        return rows.map((r) => toNote(r, viewer.id))
      }, Effect.orDie)

      const restore = Effect.fn("Notes.restore")(function*(viewer: Viewer, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such note in the archive" })
        const restored = yield* sql.withTransaction(
          Effect.gen(function*() {
            const rows = yield* sql<Row>`
              SELECT 1 FROM notes WHERE id = ${id}::uuid AND user_id = ${viewer.id}::uuid AND archived_at IS NOT NULL`
            if (rows.length === 0) return false
            yield* sql`
              UPDATE tasks SET archived_at = NULL
              WHERE source_note_id = ${id}::uuid AND archived_at = (SELECT archived_at FROM notes WHERE id = ${id}::uuid)`
            yield* sql`UPDATE notes SET archived_at = NULL WHERE id = ${id}::uuid`
            return true
          })
        ).pipe(Effect.orDie)
        if (!restored) return yield* new NotFound({ message: "No such note in the archive" })
        return yield* get(viewer, id).pipe(Effect.orDie)
      })

      const purge = Effect.fn("Notes.purge")(function*(viewer: Viewer, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such note in the archive" })
        const done = yield* sql.withTransaction(
          Effect.gen(function*() {
            const rows = yield* sql<Row>`
              SELECT 1 FROM notes WHERE id = ${id}::uuid AND user_id = ${viewer.id}::uuid AND archived_at IS NOT NULL`
            if (rows.length === 0) return false
            yield* sql`
              DELETE FROM tasks
              WHERE source_note_id = ${id}::uuid AND archived_at = (SELECT archived_at FROM notes WHERE id = ${id}::uuid)`
            yield* sql`DELETE FROM notes WHERE id = ${id}::uuid`
            return true
          })
        ).pipe(Effect.orDie)
        if (!done) return yield* new NotFound({ message: "No such note in the archive" })
      })

      const purgeAll = Effect.fn("Notes.purgeAll")(function*(viewer: Viewer) {
        yield* sql`DELETE FROM notes WHERE user_id = ${viewer.id}::uuid AND archived_at IS NOT NULL`
      }, Effect.orDie)

      const share = Effect.fn("Notes.share")(function*(viewer: Viewer, id: string, email: string) {
        yield* owned(viewer, id)
        const clean = email.trim().toLowerCase()
        if (!EMAIL.test(clean)) return yield* new Invalid({ message: "That is not an email address" })
        if (clean === viewer.email.toLowerCase()) return yield* new Invalid({ message: "You already own this note" })
        yield* sql`INSERT INTO note_shares (note_id, email) VALUES (${id}::uuid, ${clean}) ON CONFLICT DO NOTHING`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const unshare = Effect.fn("Notes.unshare")(function*(viewer: Viewer, id: string, email: string) {
        yield* owned(viewer, id)
        yield* sql`DELETE FROM note_shares WHERE note_id = ${id}::uuid AND lower(email) = lower(${email})`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const setPublic = Effect.fn("Notes.setPublic")(function*(viewer: Viewer, id: string, enabled: boolean) {
        const note = yield* owned(viewer, id)
        const token = enabled ? (note.publicToken ?? newToken()) : null
        yield* sql`UPDATE notes SET public_token = ${token} WHERE id = ${id}::uuid`.pipe(Effect.orDie)
        return yield* get(viewer, id)
      })

      const byToken = Effect.fn("Notes.byToken")(function*(token: string) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM notes n JOIN users u ON u.id = n.user_id WHERE n.public_token = ${token} AND n.archived_at IS NULL`.pipe(Effect.orDie)
        const row = Option.fromNullishOr(rows[0])
        if (Option.isNone(row) || !token) return yield* new NotFound({ message: "This link is off or never existed" })
        return toNote(row.value, null)
      })

      return Notes.of({ list, get, create, update, remove, share, unshare, setPublic, byToken, archived, restore, purge, purgeAll })
    })
  )
}
