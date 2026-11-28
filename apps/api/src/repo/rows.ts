import { Predicate } from "effect"
import { type Area, Share, Task, TaskEvent, type TaskEventKind, type TaskStatus } from "@weekboard/domain"

export type Row = Record<string, unknown>

const str = (v: unknown): string => (Predicate.isString(v) ? v : v == null ? "" : String(v))
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v))
const json = <A>(v: unknown, fallback: A): A => {
  if (Predicate.isString(v)) {
    try {
      return JSON.parse(v) as A
    } catch {
      return fallback
    }
  }
  return (v as A) ?? fallback
}

export const TASK_COLUMNS = `
  t.id::text AS id, t.title, t.status, t.area, t.day::text AS day, t.tags::text AS tags, t.people::text AS people,
  t.notes, t.slip, t.source_note_id::text AS source_note_id, n.title AS source_note_title,
  t.done_on::text AS done_on, to_json(t.archived_at)#>>'{}' AS archived_at,
  to_json(t.created_at)#>>'{}' AS created_at, to_json(t.updated_at)#>>'{}' AS updated_at,
  COALESCE((SELECT json_agg(d.depends_on::text)::text FROM task_deps d JOIN tasks x ON x.id = d.depends_on
    WHERE d.task_id = t.id AND x.archived_at IS NULL), '[]') AS deps`

export const toTask = (r: Row, opts?: { readonly redactNotes?: boolean }): Task =>
  new Task({
    id: str(r.id),
    title: str(r.title),
    status: str(r.status) as TaskStatus,
    area: str(r.area) as Area,
    day: strOrNull(r.day),
    tags: json<Array<string>>(r.tags, []),
    people: json<Array<string>>(r.people, []),
    notes: opts?.redactNotes ? "" : str(r.notes),
    deps: json<Array<string>>(r.deps, []),
    slip: Number(r.slip ?? 0),
    sourceNoteId: strOrNull(r.sourceNoteId),
    sourceNoteTitle: strOrNull(r.sourceNoteTitle),
    doneOn: strOrNull(r.doneOn),
    archivedAt: strOrNull(r.archivedAt),
    createdAt: str(r.createdAt),
    updatedAt: str(r.updatedAt)
  })

export const EVENT_COLUMNS = `
  e.task_id::text AS task_id, e.kind, e.day::text AS day, e.from_day::text AS from_day, e.to_day::text AS to_day,
  to_json(e.created_at)#>>'{}' AS at`

export const toEvent = (r: Row): TaskEvent =>
  new TaskEvent({
    taskId: str(r.taskId),
    kind: str(r.kind) as TaskEventKind,
    day: str(r.day),
    fromDay: strOrNull(r.fromDay),
    toDay: strOrNull(r.toDay),
    at: str(r.at)
  })

export const toShares = (v: unknown): Array<Share> =>
  json<Array<{ email: string; name: string | null }>>(v, []).map((s) => new Share({ email: s.email, name: s.name ?? null }))

export { json, str, strOrNull }
