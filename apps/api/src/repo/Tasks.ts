import { Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/unstable/sql"
import { Invalid, isClosed, NotFound, type Task, type TaskCreate, type TaskStatus, type TaskUpdate } from "@weekboard/domain"
import { type Row, TASK_COLUMNS, toTask } from "./rows"

export class Tasks extends Context.Service<Tasks, {
  list(userId: string, opts?: { readonly redactNotes?: boolean }): Effect.Effect<ReadonlyArray<Task>>
  get(userId: string, id: string): Effect.Effect<Task, NotFound>
  create(userId: string, input: TaskCreate): Effect.Effect<Task, Invalid>
  update(userId: string, id: string, patch: TaskUpdate): Effect.Effect<Task, NotFound | Invalid>
  remove(userId: string, id: string): Effect.Effect<void, NotFound>
  archived(userId: string): Effect.Effect<ReadonlyArray<Task>>
  restore(userId: string, id: string): Effect.Effect<Task, NotFound>
  purge(userId: string, id: string): Effect.Effect<void, NotFound>
  purgeAll(userId: string): Effect.Effect<void>
  rollover(userId: string, today: string): Effect.Effect<number>
  forNote(noteId: string, opts?: { readonly redactNotes?: boolean }): Effect.Effect<ReadonlyArray<Task>>
}>()("weekboard/Tasks") {
  static readonly layer = Layer.effect(
    Tasks,
    Effect.gen(function*() {
      const sql = yield* SqlClient.SqlClient
      const cols = sql.literal(TASK_COLUMNS)

      const list = Effect.fn("Tasks.list")(function*(userId: string, opts?: { readonly redactNotes?: boolean }) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.user_id = ${userId}::uuid AND t.archived_at IS NULL
            AND (t.status NOT IN ('done', 'dropped') OR t.updated_at > now() - interval '45 days')
          ORDER BY t.created_at`
        return rows.map((r) => toTask(r, opts))
      }, Effect.orDie)

      const find = (userId: string, id: string) =>
        sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.user_id = ${userId}::uuid AND t.id = ${id}::uuid AND t.archived_at IS NULL`.pipe(
          Effect.map((rows) => Option.fromNullishOr(rows[0]).pipe(Option.map((r) => toTask(r)))),
          Effect.orDie
        )

      const get = Effect.fn("Tasks.get")(function*(userId: string, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such task" })
        const task = yield* find(userId, id)
        if (Option.isNone(task)) return yield* new NotFound({ message: "No such task" })
        return task.value
      })

      const openDepCount = (ids: ReadonlyArray<string>) =>
        ids.length === 0
          ? Effect.succeed(0)
          : sql<Row>`SELECT count(*)::int AS n FROM tasks WHERE id IN ${sql.in(ids)} AND archived_at IS NULL AND status NOT IN ('done', 'dropped')`.pipe(
            Effect.map((r) => Number(r[0]?.n ?? 0)),
            Effect.orDie
          )

      const setDeps = Effect.fn("Tasks.setDeps")(function*(userId: string, id: string, deps: ReadonlyArray<string>) {
        const unique = [...new Set(deps)].filter((d) => d !== id && isUuid(d))
        if (unique.length > 0) {
          const owned = yield* sql<Row>`SELECT id::text AS id FROM tasks WHERE user_id = ${userId}::uuid AND archived_at IS NULL AND id IN ${sql.in(unique)}`
          if (owned.length !== unique.length) return yield* new Invalid({ message: "Unknown dependency" })
          const edges = yield* sql<Row>`
            SELECT d.task_id::text AS task_id, d.depends_on::text AS depends_on
            FROM task_deps d JOIN tasks t ON t.id = d.task_id WHERE t.user_id = ${userId}::uuid`
          const graph = new Map<string, Array<string>>()
          for (const e of edges) {
            if (String(e.taskId) === id) continue
            const list = graph.get(String(e.taskId)) ?? []
            list.push(String(e.dependsOn))
            graph.set(String(e.taskId), list)
          }
          const reaches = (from: string, seen = new Set<string>()): boolean => {
            if (from === id) return true
            if (seen.has(from)) return false
            seen.add(from)
            return (graph.get(from) ?? []).some((n) => reaches(n, seen))
          }
          if (unique.some((d) => reaches(d))) return yield* new Invalid({ message: "That would make a dependency loop" })
        }
        yield* sql`DELETE FROM task_deps WHERE task_id = ${id}::uuid`
        if (unique.length > 0) {
          yield* sql`INSERT INTO task_deps ${sql.insert(unique.map((d) => ({ task_id: id, depends_on: d })))}`
        }
      }, Effect.catchTag("SqlError", Effect.die))

      const unblockDependents = (id: string) =>
        sql`
          UPDATE tasks SET status = 'todo', updated_at = now()
          WHERE status = 'blocked'
            AND id IN (SELECT task_id FROM task_deps WHERE depends_on = ${id}::uuid)
            AND NOT EXISTS (
              SELECT 1 FROM task_deps d JOIN tasks x ON x.id = d.depends_on
              WHERE d.task_id = tasks.id AND x.archived_at IS NULL AND x.status NOT IN ('done', 'dropped')
            )`.pipe(Effect.orDie)

      const create = Effect.fn("Tasks.create")(function*(userId: string, input: TaskCreate) {
        const title = input.title.trim()
        if (!title) return yield* new Invalid({ message: "A task needs a title" })
        let status: TaskStatus = input.status ?? "todo"
        const deps = input.deps ?? []
        if (status === "todo" && (yield* openDepCount(deps)) > 0) status = "blocked"
        const done = status === "done"
        const day = input.day === undefined ? null : input.day
        const rows = yield* sql<Row>`
          INSERT INTO tasks (user_id, title, status, day, tags, people, notes, done_on)
          VALUES (
            ${userId}::uuid, ${title}, ${status},
            ${done && (!day || day < input.today) ? input.today : day}::date,
            ${JSON.stringify(input.tags ?? [])}::jsonb, ${JSON.stringify(input.people ?? [])}::jsonb,
            ${input.notes ?? ""}, ${done ? input.today : null}::date
          ) RETURNING id::text AS id`.pipe(Effect.orDie)
        const id = String(rows[0]!.id)
        if (deps.length > 0) yield* setDeps(userId, id, deps)
        return yield* get(userId, id).pipe(Effect.orDie)
      })

      const update = Effect.fn("Tasks.update")(function*(userId: string, id: string, patch: TaskUpdate) {
        const current = yield* get(userId, id)
        if (patch.title !== undefined && !patch.title.trim()) return yield* new Invalid({ message: "A task needs a title" })
        let day = patch.day === undefined ? current.day : patch.day
        let status: TaskStatus = patch.status ?? current.status
        let doneOn = current.doneOn
        let prevStatus: string | null = null
        if (patch.deps !== undefined) {
          yield* setDeps(userId, id, patch.deps)
          if (patch.status === undefined && status === "todo" && (yield* openDepCount(patch.deps)) > 0) status = "blocked"
        }
        if (status !== current.status) {
          if (status === "done") {
            doneOn = patch.today
            prevStatus = current.status
            if (!day || day < patch.today) day = patch.today
          } else {
            doneOn = null
          }
          if (status !== "dropped" && current.status === "dropped" && day && day < patch.today) day = patch.today
        }
        yield* sql`
          UPDATE tasks SET
            title = COALESCE(${patch.title?.trim() ?? null}::text, title),
            notes = COALESCE(${patch.notes ?? null}::text, notes),
            tags = COALESCE(${patch.tags ? JSON.stringify(patch.tags) : null}::jsonb, tags),
            people = COALESCE(${patch.people ? JSON.stringify(patch.people) : null}::jsonb, people),
            day = ${day}::date,
            status = ${status},
            prev_status = COALESCE(${prevStatus}::text, prev_status),
            done_on = ${doneOn}::date,
            slip = slip + ${patch.carried ? 1 : 0},
            updated_at = now()
          WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`.pipe(Effect.orDie)
        if (isClosed(status) && !isClosed(current.status)) yield* unblockDependents(id)
        return yield* get(userId, id).pipe(Effect.orDie)
      })

      const remove = Effect.fn("Tasks.remove")(function*(userId: string, id: string) {
        yield* get(userId, id)
        yield* sql`UPDATE tasks SET archived_at = now() WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`.pipe(Effect.orDie)
        yield* unblockDependents(id)
      })

      const archived = Effect.fn("Tasks.archived")(function*(userId: string) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.user_id = ${userId}::uuid AND t.archived_at IS NOT NULL
          ORDER BY t.archived_at DESC`
        return rows.map((r) => toTask(r))
      }, Effect.orDie)

      const restore = Effect.fn("Tasks.restore")(function*(userId: string, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such task in the archive" })
        const rows = yield* sql<Row>`
          UPDATE tasks SET archived_at = NULL, updated_at = now()
          WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND archived_at IS NOT NULL RETURNING id`.pipe(Effect.orDie)
        if (rows.length === 0) return yield* new NotFound({ message: "No such task in the archive" })
        yield* sql`
          UPDATE tasks SET status = 'blocked', updated_at = now()
          WHERE status = 'todo' AND archived_at IS NULL
            AND id IN (SELECT task_id FROM task_deps WHERE depends_on = ${id}::uuid)
            AND EXISTS (SELECT 1 FROM tasks r WHERE r.id = ${id}::uuid AND r.status NOT IN ('done', 'dropped'))`.pipe(Effect.orDie)
        return yield* get(userId, id).pipe(Effect.orDie)
      })

      const purge = Effect.fn("Tasks.purge")(function*(userId: string, id: string) {
        if (!isUuid(id)) return yield* new NotFound({ message: "No such task in the archive" })
        const rows = yield* sql<Row>`
          DELETE FROM tasks WHERE id = ${id}::uuid AND user_id = ${userId}::uuid AND archived_at IS NOT NULL RETURNING id`.pipe(Effect.orDie)
        if (rows.length === 0) return yield* new NotFound({ message: "No such task in the archive" })
      })

      const purgeAll = Effect.fn("Tasks.purgeAll")(function*(userId: string) {
        yield* sql`DELETE FROM tasks WHERE user_id = ${userId}::uuid AND archived_at IS NOT NULL`
      }, Effect.orDie)

      const rollover = Effect.fn("Tasks.rollover")(function*(userId: string, today: string) {
        const rows = yield* sql<Row>`
          UPDATE tasks SET day = ${today}::date, slip = slip + 1, updated_at = now()
          WHERE user_id = ${userId}::uuid AND archived_at IS NULL AND day < ${today}::date AND status NOT IN ('done', 'dropped')
          RETURNING id`
        return rows.length
      }, Effect.orDie)

      const forNote = Effect.fn("Tasks.forNote")(function*(noteId: string, opts?: { readonly redactNotes?: boolean }) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.source_note_id = ${noteId}::uuid AND t.archived_at IS NULL
          ORDER BY t.source_index NULLS LAST, t.created_at`
        return rows.map((r) => toTask(r, opts))
      }, Effect.orDie)

      return Tasks.of({ list, get, create, update, remove, archived, restore, purge, purgeAll, rollover, forNote })
    })
  )
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
