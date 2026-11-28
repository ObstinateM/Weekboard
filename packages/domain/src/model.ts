import { Schema } from "effect"

export const TASK_STATUSES = ["todo", "doing", "blocked", "waiting", "done", "dropped"] as const
export const TaskStatus = Schema.Literals(TASK_STATUSES)
export type TaskStatus = typeof TaskStatus.Type

export const isClosed = (s: TaskStatus) => s === "done" || s === "dropped"

export const DayKey = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))
export type DayKey = typeof DayKey.Type

export const GROUP_BYS = ["project", "person", "status", "day"] as const
export const GroupBy = Schema.Literals(GROUP_BYS)
export type GroupBy = typeof GroupBy.Type

export const CarryMode = Schema.Literals(["auto", "tray"])
export type CarryMode = typeof CarryMode.Type

// Personal or work: every task and meeting note belongs to one, so work can be shown alone (screen sharing).
export const AREAS = ["personal", "work"] as const
export const Area = Schema.Literals(AREAS)
export type Area = typeof Area.Type

export const Tags = Schema.Array(Schema.String)

export class Me extends Schema.Class<Me>("Me")({
  id: Schema.String,
  email: Schema.String,
  name: Schema.String,
  carryMode: CarryMode,
  defaultArea: Area
}) {}

export class Task extends Schema.Class<Task>("Task")({
  id: Schema.String,
  title: Schema.String,
  status: TaskStatus,
  area: Area,
  day: Schema.NullOr(DayKey),
  tags: Tags,
  people: Tags,
  notes: Schema.String,
  deps: Schema.Array(Schema.String),
  slip: Schema.Int,
  sourceNoteId: Schema.NullOr(Schema.String),
  sourceNoteTitle: Schema.NullOr(Schema.String),
  doneOn: Schema.NullOr(DayKey),
  archivedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
}) {}

export const TaskCreate = Schema.Struct({
  title: Schema.NonEmptyString,
  status: Schema.optional(TaskStatus),
  // Omitted: the user's default area.
  area: Schema.optional(Area),
  day: Schema.optional(Schema.NullOr(DayKey)),
  tags: Schema.optional(Tags),
  people: Schema.optional(Tags),
  notes: Schema.optional(Schema.String),
  deps: Schema.optional(Schema.Array(Schema.String)),
  today: DayKey
})
export type TaskCreate = typeof TaskCreate.Type

export const TaskUpdate = Schema.Struct({
  title: Schema.optional(Schema.NonEmptyString),
  status: Schema.optional(TaskStatus),
  area: Schema.optional(Area),
  day: Schema.optional(Schema.NullOr(DayKey)),
  tags: Schema.optional(Tags),
  people: Schema.optional(Tags),
  notes: Schema.optional(Schema.String),
  deps: Schema.optional(Schema.Array(Schema.String)),
  carried: Schema.optional(Schema.Boolean),
  // With status "done": the earlier day the work was really finished on, when it is only being ticked off now.
  doneOn: Schema.optional(DayKey),
  today: DayKey
})
export type TaskUpdate = typeof TaskUpdate.Type

export class Share extends Schema.Class<Share>("Share")({
  email: Schema.String,
  name: Schema.NullOr(Schema.String)
}) {}

export class Note extends Schema.Class<Note>("Note")({
  id: Schema.String,
  ownerId: Schema.String,
  ownerName: Schema.String,
  title: Schema.String,
  area: Area,
  date: DayKey,
  time: Schema.String,
  text: Schema.String,
  tags: Tags,
  people: Tags,
  publicToken: Schema.NullOr(Schema.String),
  shares: Schema.Array(Share),
  canEdit: Schema.Boolean,
  archivedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String
}) {}

export const NoteCreate = Schema.Struct({
  title: Schema.optional(Schema.String),
  // Omitted: the user's default area. Tasks from its "> " lines take it unless a line names another.
  area: Schema.optional(Area),
  date: DayKey,
  time: Schema.String,
  text: Schema.optional(Schema.String)
})
export type NoteCreate = typeof NoteCreate.Type

export const NoteUpdate = Schema.Struct({
  title: Schema.optional(Schema.String),
  // Moves the tasks still linked to its "> " lines along with it.
  area: Schema.optional(Area),
  date: Schema.optional(DayKey),
  time: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String)
})
export type NoteUpdate = typeof NoteUpdate.Type

export class SavedView extends Schema.Class<SavedView>("SavedView")({
  id: Schema.String,
  ownerId: Schema.String,
  ownerName: Schema.String,
  name: Schema.String,
  groupBy: GroupBy,
  filter: Schema.String,
  hideDone: Schema.Boolean,
  blockersOnly: Schema.Boolean,
  publicToken: Schema.NullOr(Schema.String),
  shares: Schema.Array(Share),
  canEdit: Schema.Boolean
}) {}

export const ViewCreate = Schema.Struct({
  name: Schema.NonEmptyString,
  groupBy: GroupBy,
  filter: Schema.String,
  hideDone: Schema.Boolean,
  blockersOnly: Schema.Boolean
})
export type ViewCreate = typeof ViewCreate.Type

export const ViewUpdate = Schema.Struct({
  name: Schema.optional(Schema.NonEmptyString),
  groupBy: Schema.optional(GroupBy),
  filter: Schema.optional(Schema.String),
  hideDone: Schema.optional(Schema.Boolean),
  blockersOnly: Schema.optional(Schema.Boolean)
})
export type ViewUpdate = typeof ViewUpdate.Type

export class SharedBoard extends Schema.Class<SharedBoard>("SharedBoard")({
  view: SavedView,
  tasks: Schema.Array(Task)
}) {}

export class PublicNote extends Schema.Class<PublicNote>("PublicNote")({
  note: Note,
  tasks: Schema.Array(Task)
}) {}

export class AuthOptions extends Schema.Class<AuthOptions>("AuthOptions")({
  password: Schema.Boolean,
  signup: Schema.Boolean,
  oidc: Schema.NullOr(Schema.String)
}) {}

export class Archive extends Schema.Class<Archive>("Archive")({
  tasks: Schema.Array(Task),
  notes: Schema.Array(Note)
}) {}

// A personal access token for scripts and agents. The secret itself is shown once, when it is created.
export class ApiToken extends Schema.Class<ApiToken>("ApiToken")({
  id: Schema.String,
  name: Schema.String,
  hint: Schema.String,
  createdAt: Schema.String,
  lastUsedAt: Schema.NullOr(Schema.String)
}) {}

export const ApiTokenCreate = Schema.Struct({ name: Schema.NonEmptyString })
export type ApiTokenCreate = typeof ApiTokenCreate.Type

export class ApiTokenCreated extends Schema.Class<ApiTokenCreated>("ApiTokenCreated")({
  token: ApiToken,
  secret: Schema.String
}) {}

export const ShareRequest = Schema.Struct({ email: Schema.String })
export const PublicLinkRequest = Schema.Struct({ enabled: Schema.Boolean })
export const TASK_EVENT_KINDS = ["done", "dropped", "reopened", "slipped"] as const
export const TaskEventKind = Schema.Literals(TASK_EVENT_KINDS)
export type TaskEventKind = typeof TaskEventKind.Type

// "slipped" means an unfinished task left the past day it was planned for (fromDay), carried to toDay or the inbox.
// "done" carries a toDay only when the task was ticked off late, for the earlier day it was finished on.
export class TaskEvent extends Schema.Class<TaskEvent>("TaskEvent")({
  taskId: Schema.String,
  kind: TaskEventKind,
  day: DayKey,
  fromDay: Schema.NullOr(DayKey),
  toDay: Schema.NullOr(DayKey),
  at: Schema.String
}) {}

export class History extends Schema.Class<History>("History")({
  tasks: Schema.Array(Task),
  events: Schema.Array(TaskEvent)
}) {}

export const HistoryQuery = Schema.Struct({ from: DayKey, to: DayKey })
export const RolloverRequest = Schema.Struct({ today: DayKey })
export const RolloverResult = Schema.Struct({ rolled: Schema.Int })
export const SettingsUpdate = Schema.Struct({ carryMode: Schema.optional(CarryMode), defaultArea: Schema.optional(Area) })

export class NotFound extends Schema.TaggedError<NotFound>()("NotFound", { message: Schema.String }, {
  httpApiStatus: 404
}) {}

export class Forbidden extends Schema.TaggedError<Forbidden>()("Forbidden", { message: Schema.String }, {
  httpApiStatus: 403
}) {}

export class Invalid extends Schema.TaggedError<Invalid>()("Invalid", { message: Schema.String }, {
  httpApiStatus: 400
}) {}
