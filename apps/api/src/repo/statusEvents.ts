import { Array as Arr, Effect } from "effect"
import type { SqlClient } from "effect/sql"
import { stuckEvents, type TaskStatus } from "@weekboard/domain"

export interface StatusChange {
  readonly taskId: string
  /** null: the task was just created with this status. */
  readonly from: TaskStatus | null
  readonly to: TaskStatus
}

// Every path that changes a task's status goes through here, so the retro can tell how long work stayed
// blocked or waiting: creating, editing, dependencies finishing or coming back, and action lines in notes.
export const logStatusChanges = (sql: SqlClient.SqlClient, userId: string, day: string, changes: ReadonlyArray<StatusChange>) => {
  const rows: ReadonlyArray<Record<string, unknown>> = changes.flatMap((c) => stuckEvents(c.from, c.to).map((kind) => ({ task_id: c.taskId, user_id: userId, kind, day })))
  return Arr.isReadonlyArrayNonEmpty(rows) ? sql`INSERT INTO task_events ${sql.insert(rows)}`.pipe(Effect.asVoid) : Effect.void
}
