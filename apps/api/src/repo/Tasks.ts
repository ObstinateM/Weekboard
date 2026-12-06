import { Array as Arr, Context, Effect, Layer, Option } from "effect"
import { SqlClient } from "effect/sql"
import {
  diffDays,
  History,
  Invalid,
  isClosed,
  MAX_HISTORY_DAYS,
  NotFound,
  type Task,
  type TaskCreate,
  type TaskEvent,
  type TaskEventKind,
  type TaskStatus,
  type TaskUpdate
} from "@weekboard/domain"
import { AppConfig, todayIn } from "../config"
import { EVENT_COLUMNS, type Row, TASK_COLUMNS, toEvent, toTask } from "./rows"
import { logStatusChanges } from "./statusEvents"

export class Tasks extends Context.Service<Tasks, {
  list(userId: string, opts?: { readonly redactNotes?: boolean }): Effect.Effect<ReadonlyArray<Task>>
  history(userId: string, from: string, to: string): Effect.Effect<History, Invalid>
  events(userId: string, id: string): Effect.Effect<ReadonlyArray<TaskEvent>, NotFound>
  eventsOf(userId: string, ids: ReadonlyArray<string>): Effect.Effect<ReadonlyArray<TaskEvent>>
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
      const config = yield* AppConfig
      const serverToday = todayIn(config.timeZone)
      const cols = sql.literal(TASK_COLUMNS)
      const eventCols = sql.literal(EVENT_COLUMNS)

      const list = Effect.fn("Tasks.list")(function*(userId: string, opts?: { readonly redactNotes?: boolean }) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.user_id = ${userId}::uuid AND t.archived_at IS NULL
            AND (t.status NOT IN ('done', 'dropped') OR t.updated_at > now() - interval '45 days')
          ORDER BY t.created_at`
        return rows.map((r) => toTask(r, opts))
      }, Effect.orDie)

      // Every task closed, planned, or left open in the range, however old (the list above forgets closed work
      // after 45 days), with all of their events.
      const history = Effect.fn("Tasks.history")(function*(userId: string, from: string, to: string) {
        if (from > to) return yield* new Invalid({ message: "The range ends before it starts" })
        if (diffDays(from, to) >= MAX_HISTORY_DAYS) return yield* new Invalid({ message: `Pick a range of at most ${MAX_HISTORY_DAYS} days` })
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.user_id = ${userId}::uuid AND t.archived_at IS NULL
            AND (
              t.done_on BETWEEN ${from}::date AND ${to}::date OR t.day BETWEEN ${from}::date AND ${to}::date
              OR t.id IN (
                SELECT task_id FROM task_events WHERE user_id = ${userId}::uuid
                  AND (day BETWEEN ${from}::date AND ${to}::date OR from_day BETWEEN ${from}::date AND ${to}::date)
              )
            )
          ORDER BY t.done_on NULLS LAST, t.updated_at`.pipe(Effect.orDie)
        const tasks = rows.map((r) => toTask(r))
        const events = tasks.length === 0
          ? []
          : yield* sql<Row>`SELECT ${eventCols} FROM task_events e WHERE e.task_id IN ${sql.in(tasks.map((t) => t.id))} ORDER BY e.id`.pipe(
            Effect.map((r) => r.map(toEvent)),
            Effect.orDie
          )
        return new History({ tasks, events })
      })

      const events = Effect.fn("Tasks.events")(function*(userId: string, id: string) {
        const task = yield* get(userId, id)
        const rows = yield* sql<Row>`SELECT ${eventCols} FROM task_events e WHERE e.task_id = ${task.id}::uuid ORDER BY e.id`.pipe(Effect.orDie)
        return rows.map(toEvent)
      })

      const eventsOf = Effect.fn("Tasks.eventsOf")(function*(userId: string, ids: ReadonlyArray<string>) {
        if (ids.length === 0) return []
        const rows = yield* sql<Row>`
          SELECT ${eventCols} FROM task_events e WHERE e.user_id = ${userId}::uuid AND e.task_id IN ${sql.in(ids)} ORDER BY e.id`
        return rows.map(toEvent)
      }, Effect.orDie)

      const record = (userId: string, id: string, today: string, list: ReadonlyArray<{ kind: TaskEventKind; from?: string | null; to?: string | null }>) =>
        Arr.isReadonlyArrayNonEmpty(list)
          ? sql`INSERT INTO task_events ${sql.insert(Arr.map(list, (e) => ({ task_id: id, user_id: userId, kind: e.kind, day: today, from_day: e.from ?? null, to_day: e.to ?? null })))}`.pipe(
            Effect.asVoid
          )
          : Effect.void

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
        if (Arr.isReadonlyArrayNonEmpty(unique)) {
          yield* sql`INSERT INTO task_deps ${sql.insert(Arr.map(unique, (d) => ({ task_id: id, depends_on: d })))}`
        }
      }, Effect.catchTag("SqlError", Effect.die))

      const unblockDependents = (userId: string, id: string, day: string) =>
        sql<Row>`
          UPDATE tasks SET status = 'todo', updated_at = now()
          WHERE status = 'blocked'
            AND id IN (SELECT task_id FROM task_deps WHERE depends_on = ${id}::uuid)
            AND NOT EXISTS (
              SELECT 1 FROM task_deps d JOIN tasks x ON x.id = d.depends_on
              WHERE d.task_id = tasks.id AND x.archived_at IS NULL AND x.status NOT IN ('done', 'dropped')
            )
          RETURNING id::text AS id`.pipe(
          Effect.flatMap((rows) => logStatusChanges(sql, userId, day, rows.map((r) => ({ taskId: String(r.id), from: "blocked", to: "todo" })))),
          Effect.orDie
        )

      const create = Effect.fn("Tasks.create")(function*(userId: string, input: TaskCreate) {
        const title = input.title.trim()
        if (!title) return yield* new Invalid({ message: "A task needs a title" })
        let status: TaskStatus = input.status ?? "todo"
        const deps = input.deps ?? []
        if (status === "todo" && (yield* openDepCount(deps)) > 0) status = "blocked"
        const done = status === "done"
        const day = input.day === undefined ? null : input.day
        const rows = yield* sql<Row>`
          INSERT INTO tasks (user_id, title, status, area, day, tags, people, notes, done_on)
          VALUES (
            ${userId}::uuid, ${title}, ${status},
            COALESCE(${input.area ?? null}::text, (SELECT default_area FROM users WHERE id = ${userId}::uuid)),
            ${done && (!day || day < input.today) ? input.today : day}::date,
            ${JSON.stringify(input.tags ?? [])}::jsonb, ${JSON.stringify(input.people ?? [])}::jsonb,
            ${input.notes ?? ""}, ${done ? input.today : null}::date
          ) RETURNING id::text AS id`.pipe(Effect.orDie)
        const id = String(rows[0]!.id)
        if (done) yield* record(userId, id, input.today, [{ kind: "done" }]).pipe(Effect.orDie)
        yield* logStatusChanges(sql, userId, input.today, [{ taskId: id, from: null, to: status }]).pipe(Effect.orDie)
        if (deps.length > 0) yield* setDeps(userId, id, deps)
        return yield* get(userId, id).pipe(Effect.orDie)
      })

      const update = Effect.fn("Tasks.update")(function*(userId: string, id: string, patch: TaskUpdate) {
        const current = yield* get(userId, id)
        if (patch.title !== undefined && !patch.title.trim()) return yield* new Invalid({ message: "A task needs a title" })
        if (patch.doneOn !== undefined && patch.doneOn > patch.today) return yield* new Invalid({ message: "A task cannot be finished in the future" })
        let day = patch.day === undefined ? current.day : patch.day
        let status: TaskStatus = patch.status ?? current.status
        let doneOn = current.doneOn
        let prevStatus: string | null = null
        if (patch.deps !== undefined) {
          yield* setDeps(userId, id, patch.deps)
          if (patch.status === undefined && status === "todo" && (yield* openDepCount(patch.deps)) > 0) status = "blocked"
        }
        const events: Array<{ kind: TaskEventKind; from?: string | null; to?: string | null }> = []
        if (status !== current.status) {
          if (status === "done") {
            doneOn = patch.doneOn ?? patch.today
            prevStatus = current.status
            // Finished on an earlier day: file it there, wherever it was planned.
            if (!day || day < doneOn || doneOn < patch.today) day = doneOn
            events.push({ kind: "done", to: doneOn < patch.today ? doneOn : null })
          } else {
            if (status === "dropped") events.push({ kind: "dropped" })
            else if (isClosed(current.status)) events.push({ kind: "reopened" })
            doneOn = null
            if (status !== "dropped" && current.status === "dropped" && day && day < patch.today) day = patch.today
          }
        }
        // Unfinished work leaving a day that is already over, including by being finished late.
        if (!isClosed(current.status) && current.day && current.day < patch.today && day !== current.day) {
          events.unshift({ kind: "slipped", from: current.day, to: day })
        }
        yield* sql.withTransaction(Effect.andThen(sql`
          UPDATE tasks SET
            title = COALESCE(${patch.title?.trim() ?? null}::text, title),
            notes = COALESCE(${patch.notes ?? null}::text, notes),
            area = COALESCE(${patch.area ?? null}::text, area),
            tags = COALESCE(${patch.tags ? JSON.stringify(patch.tags) : null}::jsonb, tags),
            people = COALESCE(${patch.people ? JSON.stringify(patch.people) : null}::jsonb, people),
            day = ${day}::date,
            status = ${status},
            prev_status = COALESCE(${prevStatus}::text, prev_status),
            done_on = ${doneOn}::date,
            slip = slip + ${patch.carried ? 1 : 0},
            updated_at = now()
          WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`, Effect.andThen(
          record(userId, id, patch.today, events),
          logStatusChanges(sql, userId, patch.today, [{ taskId: id, from: current.status, to: status }])
        ))).pipe(Effect.orDie)
        if (isClosed(status) && !isClosed(current.status)) yield* unblockDependents(userId, id, patch.today)
        return yield* get(userId, id).pipe(Effect.orDie)
      })

      const remove = Effect.fn("Tasks.remove")(function*(userId: string, id: string) {
        yield* get(userId, id)
        yield* sql`UPDATE tasks SET archived_at = now() WHERE id = ${id}::uuid AND user_id = ${userId}::uuid`.pipe(Effect.orDie)
        yield* unblockDependents(userId, id, yield* serverToday)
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
        const reblocked = yield* sql<Row>`
          UPDATE tasks SET status = 'blocked', updated_at = now()
          WHERE status = 'todo' AND archived_at IS NULL
            AND id IN (SELECT task_id FROM task_deps WHERE depends_on = ${id}::uuid)
            AND EXISTS (SELECT 1 FROM tasks r WHERE r.id = ${id}::uuid AND r.status NOT IN ('done', 'dropped'))
          RETURNING id::text AS id`.pipe(Effect.orDie)
        yield* logStatusChanges(sql, userId, yield* serverToday, reblocked.map((r) => ({ taskId: String(r.id), from: "todo", to: "blocked" }))).pipe(Effect.orDie)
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
        const rows = yield* sql.withTransaction(Effect.andThen(sql`
          INSERT INTO task_events (task_id, user_id, kind, day, from_day, to_day)
          SELECT id, user_id, 'slipped', ${today}::date, day, ${today}::date FROM tasks
          WHERE user_id = ${userId}::uuid AND archived_at IS NULL AND day < ${today}::date AND status NOT IN ('done', 'dropped')`, sql<Row>`
          UPDATE tasks SET day = ${today}::date, slip = slip + 1, updated_at = now()
          WHERE user_id = ${userId}::uuid AND archived_at IS NULL AND day < ${today}::date AND status NOT IN ('done', 'dropped')
          RETURNING id`))
        return rows.length
      }, Effect.orDie)

      const forNote = Effect.fn("Tasks.forNote")(function*(noteId: string, opts?: { readonly redactNotes?: boolean }) {
        const rows = yield* sql<Row>`
          SELECT ${cols} FROM tasks t LEFT JOIN notes n ON n.id = t.source_note_id
          WHERE t.source_note_id = ${noteId}::uuid AND t.archived_at IS NULL
          ORDER BY t.source_index NULLS LAST, t.created_at`
        return rows.map((r) => toTask(r, opts))
      }, Effect.orDie)

      return Tasks.of({ list, history, events, eventsOf, get, create, update, remove, archived, restore, purge, purgeAll, rollover, forNote })
    })
  )
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
