import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { McpProtocol, McpServer, Tool, Toolkit } from "effect/ai"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import {
  Area,
  CurrentUser,
  dailyText,
  DayKey,
  Forbidden,
  GROUP_BYS,
  Invalid,
  isClosed,
  matchesFilter,
  type Note,
  NoteKind,
  NotFound,
  RetroNoteRef,
  RetroPoint,
  type SavedView,
  type Task,
  TaskEvent,
  TaskStatus,
  Tags
} from "@weekboard/domain"
import { AppConfig } from "../config"
import { boardFor } from "../http/handlers"
import { ApiTokens } from "../repo/ApiTokens"
import { Notes } from "../repo/Notes"
import { RetroPoints } from "../repo/RetroPoints"
import { Rituals } from "../repo/Rituals"
import { Tasks } from "../repo/Tasks"
import { Views } from "../repo/Views"

export const MCP_PATH = "/mcp"

const INSTRUCTIONS = `Weekboard is the user's weekly planner. Tasks have a day (YYYY-MM-DD) or none, which means the inbox.
Statuses: todo, doing, blocked, waiting, done, dropped. Tags are written #tag and people @name, both lowercase.
Every task and note is either personal or work (its area); new ones take the user's default area unless you pass one.
Meeting notes turn their lines into work: a line starting with "> " becomes a task linked to the note, a line starting with "! " is a decision.
A note is a meeting or a retro (its kind). A retro closes a sprint, is always work, and covers the days since the previous retro.
During a sprint the user notes retro points, private lines for their next retro. get_daily gives their stand-up update.
Deleting archives: archive_task can be undone with restore_task. Change the user's planner only when they asked for it.`

const Day = DayKey.annotate({ description: "A day as YYYY-MM-DD" })
const TaskId = Schema.String.annotate({ description: "A task id, from list_tasks" })
const NoteId = Schema.String.annotate({ description: "A note id, from list_notes" })
const AreaIn = Area.annotate({ description: "personal or work" })

const TaskOut = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  status: TaskStatus,
  area: Area,
  day: Schema.NullOr(DayKey).annotate({ description: "null: in the inbox, not planned for a day" }),
  tags: Tags,
  people: Tags,
  notes: Schema.String,
  deps: Schema.Array(Schema.String).annotate({ description: "Ids of the tasks this one waits for" }),
  slip: Schema.Int.annotate({ description: "How many times it was carried over to a later day" }),
  doneOn: Schema.NullOr(DayKey),
  sourceNote: Schema.NullOr(Schema.Struct({ id: Schema.String, title: Schema.String }))
})

const toTaskOut = (t: Task): typeof TaskOut.Type => ({
  id: t.id,
  title: t.title,
  status: t.status,
  area: t.area,
  day: t.day,
  tags: t.tags,
  people: t.people,
  notes: t.notes,
  deps: t.deps,
  slip: t.slip,
  doneOn: t.doneOn,
  sourceNote: t.sourceNoteId ? { id: t.sourceNoteId, title: t.sourceNoteTitle ?? "" } : null
})

const NoteSummary = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  area: Area,
  kind: NoteKind.annotate({ description: "meeting, or retro for the retro that closes a sprint" }),
  date: DayKey,
  time: Schema.String,
  tags: Tags,
  people: Tags,
  owner: Schema.String,
  canEdit: Schema.Boolean.annotate({ description: "false for a note someone else shared with the user" })
})

const NoteOut = Schema.Struct({ ...NoteSummary.fields, text: Schema.String })

const toNoteSummary = (n: Note): typeof NoteSummary.Type => ({
  id: n.id,
  title: n.title,
  area: n.area,
  kind: n.kind,
  date: n.date,
  time: n.time,
  tags: n.tags,
  people: n.people,
  owner: n.ownerName,
  canEdit: n.canEdit
})

const toNoteOut = (n: Note): typeof NoteOut.Type => ({ ...toNoteSummary(n), text: n.text })

const ViewOut = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  groupBy: Schema.Literals(GROUP_BYS),
  filter: Schema.String,
  hideDone: Schema.Boolean,
  blockersOnly: Schema.Boolean,
  owner: Schema.String,
  canEdit: Schema.Boolean
})

const toViewOut = (v: SavedView): typeof ViewOut.Type => ({
  id: v.id,
  name: v.name,
  groupBy: v.groupBy,
  filter: v.filter,
  hideDone: v.hideDone,
  blockersOnly: v.blockersOnly,
  owner: v.ownerName,
  canEdit: v.canEdit
})

const ListTasks = Tool.make("list_tasks", {
  description:
    "List the user's tasks with today's date. Without arguments: every open task (todo, doing, blocked, waiting), planned or in the inbox. Closed tasks (done, dropped) stay listed here for 45 days; use task_history for older work.",
  parameters: Schema.Struct({
    from: Schema.optional(Day).annotate({ description: "Only tasks planned (or finished) on this day or later" }),
    to: Schema.optional(Day).annotate({ description: "Only tasks planned (or finished) on this day or earlier" }),
    inbox: Schema.optional(Schema.Boolean).annotate({ description: "true: only tasks in the inbox, with no day" }),
    status: Schema.optional(Schema.Array(TaskStatus)).annotate({ description: "Statuses to include. Default: todo, doing, blocked, waiting" }),
    area: Schema.optional(AreaIn).annotate({ description: "Only personal or only work tasks. Default both" }),
    filter: Schema.optional(Schema.String).annotate({
      description: "The app's filter syntax: words match the title, #tag a tag, @name a person, !status a status, ~work or ~personal an area. Example: \"#launch @marie\""
    })
  }),
  success: Schema.Struct({ today: DayKey, tasks: Schema.Array(TaskOut) })
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const GetTask = Tool.make("get_task", {
  description:
    "One task with its history: when it was done, dropped, reopened, carried over to another day, or became blocked or waiting and freed again (blocked, waiting and freed are recorded since version 2.1).",
  parameters: Schema.Struct({ id: TaskId }),
  success: Schema.Struct({ task: TaskOut, events: Schema.Array(TaskEvent) }),
  failure: NotFound
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const CreateTask = Tool.make("create_task", {
  description: "Add a task. Only when the user asked for it.",
  parameters: Schema.Struct({
    title: Schema.NonEmptyString,
    area: Schema.optional(AreaIn).annotate({ description: "personal or work. Default: the user's default area" }),
    day: Schema.optional(Schema.NullOr(Day)).annotate({ description: "The day to plan it for. Omit or null for the inbox" }),
    status: Schema.optional(TaskStatus).annotate({ description: "Default todo, or blocked when a dependency is still open" }),
    tags: Schema.optional(Tags).annotate({ description: "Like [\"#launch\"]" }),
    people: Schema.optional(Tags).annotate({ description: "Like [\"@marie\"]" }),
    notes: Schema.optional(Schema.String),
    deps: Schema.optional(Schema.Array(TaskId)).annotate({ description: "Tasks this one waits for" })
  }),
  success: TaskOut,
  failure: Invalid
}).annotate(Tool.Destructive, false)

const UpdateTask = Tool.make("update_task", {
  description:
    "Change a task: rename it, set its status or area, move it to another day or the inbox, edit its tags, people, notes or dependencies. Only the fields you pass change. Only when the user asked for it.",
  parameters: Schema.Struct({
    id: TaskId,
    title: Schema.optional(Schema.NonEmptyString),
    status: Schema.optional(TaskStatus),
    area: Schema.optional(AreaIn),
    day: Schema.optional(Schema.NullOr(Day)).annotate({ description: "null moves it to the inbox" }),
    tags: Schema.optional(Tags).annotate({ description: "Replaces every tag" }),
    people: Schema.optional(Tags).annotate({ description: "Replaces every person" }),
    notes: Schema.optional(Schema.String).annotate({ description: "Replaces the notes" }),
    deps: Schema.optional(Schema.Array(TaskId)).annotate({ description: "Replaces the dependencies" }),
    doneOn: Schema.optional(Day).annotate({ description: "With status done: the earlier day it was really finished on" })
  }),
  success: TaskOut,
  failure: Schema.Union([NotFound, Invalid])
}).annotate(Tool.Destructive, false)

const ArchiveTask = Tool.make("archive_task", {
  description: "Delete a task the way the app does: move it to the archive, where restore_task brings it back. Only when the user asked for it.",
  parameters: Schema.Struct({ id: TaskId }),
  success: Schema.Struct({ archived: Schema.String }),
  failure: NotFound
}).annotate(Tool.Destructive, false).annotate(Tool.Idempotent, true)

const RestoreTask = Tool.make("restore_task", {
  description: "Bring an archived task back.",
  parameters: Schema.Struct({ id: TaskId }),
  success: TaskOut,
  failure: NotFound
}).annotate(Tool.Destructive, false).annotate(Tool.Idempotent, true)

const TaskHistory = Tool.make("task_history", {
  description:
    "What happened over a period, however long ago: every task finished, dropped, planned or carried over between from and to, with its events. Use it for a week or month review.",
  parameters: Schema.Struct({ from: Day, to: Day }),
  success: Schema.Struct({ tasks: Schema.Array(TaskOut), events: Schema.Array(TaskEvent) }),
  failure: Invalid
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const ListNotes = Tool.make("list_notes", {
  description: "Meeting notes the user wrote or that were shared with them, newest first, without their text (use get_note).",
  parameters: Schema.Struct({
    from: Schema.optional(Day),
    to: Schema.optional(Day),
    search: Schema.optional(Schema.String).annotate({ description: "Words to look for in the title and the text" })
  }),
  success: Schema.Struct({ notes: Schema.Array(NoteSummary) })
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const GetNote = Tool.make("get_note", {
  description: "A note's full text and the tasks its \"> \" lines created.",
  parameters: Schema.Struct({ id: NoteId }),
  success: Schema.Struct({ note: NoteOut, tasks: Schema.Array(TaskOut) }),
  failure: NotFound
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const CreateNote = Tool.make("create_note", {
  description:
    "Write a meeting note. In the text, a line \"> call the bank #admin @marie ^fri\" becomes a task (#tag, @person, ^day: today, tomorrow, a weekday or YYYY-MM-DD, ~personal or ~work) and a line \"! we ship on monday\" is a decision. The tasks take the note's area unless their line names one. Only when the user asked for it.",
  parameters: Schema.Struct({
    title: Schema.optional(Schema.String),
    area: Schema.optional(AreaIn).annotate({ description: "personal or work. Default: the user's default area" }),
    kind: Schema.optional(NoteKind).annotate({ description: "meeting (default) or retro. A retro is always work" }),
    date: Schema.optional(Day).annotate({ description: "Default today" }),
    time: Schema.optional(Schema.String).annotate({ description: "Like 14:30. Default none" }),
    text: Schema.optional(Schema.String)
  }),
  success: NoteOut
}).annotate(Tool.Destructive, false)

const UpdateNote = Tool.make("update_note", {
  description:
    "Change a note the user owns. text replaces the whole text: get_note first and send it back with your change. Tasks follow their \"> \" lines. Only when the user asked for it.",
  parameters: Schema.Struct({
    id: NoteId,
    title: Schema.optional(Schema.String),
    area: Schema.optional(AreaIn).annotate({ description: "Moves the note and the tasks of its \"> \" lines" }),
    kind: Schema.optional(NoteKind).annotate({ description: "meeting or retro. Turning a note into a retro moves it to work" }),
    date: Schema.optional(Day),
    time: Schema.optional(Schema.String),
    text: Schema.optional(Schema.String)
  }),
  success: NoteOut,
  failure: Schema.Union([NotFound, Forbidden, Invalid])
}).annotate(Tool.Destructive, false)

const GetDaily = Tool.make("get_daily", {
  description:
    "The user's stand-up update, work only: what they finished since their last working day (and this morning), what is in progress or planned for today, and what is blocked or waiting, on whom and since when. text is the same update as plain text, ready to paste in a chat.",
  parameters: Tool.EmptyParams,
  success: Schema.Struct({
    today: DayKey,
    since: Schema.NullOr(DayKey).annotate({ description: "The last day before today with finished work" }),
    text: Schema.String,
    done: Schema.Array(TaskOut),
    planned: Schema.Array(TaskOut),
    stuck: Schema.Array(Schema.Struct({
      task: TaskOut,
      since: Schema.NullOr(DayKey).annotate({ description: "When it became blocked or waiting; null when that is not known" })
    }))
  })
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const AddRetroPoint = Tool.make("add_retro_point", {
  description:
    "Note a point for the user's next retro: something that helped or got in the way during the sprint, in one line. It stays private until the user adds it to the retro note. Only when the user asked for it.",
  parameters: Schema.Struct({
    text: Schema.NonEmptyString,
    day: Schema.optional(Day).annotate({ description: "The day it happened. Default today" })
  }),
  success: RetroPoint,
  failure: Invalid
}).annotate(Tool.Destructive, false)

const GetRetro = Tool.make("get_retro", {
  description:
    "Material for a retro, work only, over its period (from the day after the previous retro to the retro's date): the previous retro's actions and where they stand, the points the user noted, what was blocked or waiting and for how many days, what slipped to a later day twice or more, what was dropped, and how many tasks were done.",
  parameters: Schema.Struct({
    note: Schema.optional(NoteId).annotate({ description: "A retro note's id. Default: the next retro note from today on, or the sprint in progress" })
  }),
  success: Schema.Struct({
    from: DayKey,
    to: DayKey,
    note: Schema.NullOr(RetroNoteRef).annotate({ description: "The retro note prepared; null for the sprint in progress with no retro planned" }),
    previous: Schema.NullOr(RetroNoteRef),
    previousActions: Schema.Array(TaskOut),
    points: Schema.Array(RetroPoint),
    stuck: Schema.Array(Schema.Struct({
      task: TaskOut,
      days: Schema.NullOr(Schema.Int).annotate({ description: "Days blocked or waiting in the period; null when it started before this was recorded" })
    })),
    slipped: Schema.Array(Schema.Struct({ task: TaskOut, times: Schema.Int })),
    dropped: Schema.Array(TaskOut),
    done: Schema.Int
  }),
  failure: Schema.Union([NotFound, Forbidden, Invalid])
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const ListViews = Tool.make("list_views", {
  description: "The user's saved board views, and the ones shared with them.",
  parameters: Schema.Struct({ owner: Schema.optional(Schema.Literals(["me", "anyone"])).annotate({ description: "Default anyone" }) }),
  success: Schema.Struct({ views: Schema.Array(ViewOut) })
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

const GetBoard = Tool.make("get_board", {
  description: "The tasks a saved view shows, filtered as it was saved, with the open tasks they depend on.",
  parameters: Schema.Struct({ id: Schema.String.annotate({ description: "A view id, from list_views" }) }),
  success: Schema.Struct({ view: ViewOut, tasks: Schema.Array(TaskOut) }),
  failure: NotFound
}).annotate(Tool.Readonly, true).annotate(Tool.Destructive, false)

export const WeekboardTools = Toolkit.make(
  ListTasks,
  GetTask,
  CreateTask,
  UpdateTask,
  ArchiveTask,
  RestoreTask,
  TaskHistory,
  ListNotes,
  GetNote,
  CreateNote,
  UpdateNote,
  GetDaily,
  AddRetroPoint,
  GetRetro,
  ListViews,
  GetBoard
)

const OPEN = new Set<string>(["todo", "doing", "blocked", "waiting"])

const inRange = (day: string | null, from: string | undefined, to: string | undefined) =>
  day !== null && (from === undefined || day >= from) && (to === undefined || day <= to)

// The bearer middleware below put the caller there; tools never run without it.
const caller = Effect.serviceOption(CurrentUser).pipe(
  Effect.flatMap(Option.match({ onNone: () => Effect.die("MCP tool called without an authenticated user"), onSome: Effect.succeed }))
)

const WeekboardToolsLive = WeekboardTools.toLayer(
  Effect.gen(function*() {
    const tasks = yield* Tasks
    const notes = yield* Notes
    const views = yield* Views
    const rituals = yield* Rituals
    const points = yield* RetroPoints
    const config = yield* AppConfig
    const today = Effect.map(DateTime.now, (now) => DateTime.formatIsoDate(DateTime.setZone(now, config.timeZone)))

    return WeekboardTools.of({
      list_tasks: Effect.fn("mcp.list_tasks")(function*(p) {
        const user = yield* caller
        const all = yield* tasks.list(user.id)
        const statuses = new Set<string>(p.status ?? OPEN)
        const ranged = p.from !== undefined || p.to !== undefined
        const found = all.filter((t) =>
          statuses.has(t.status) &&
          (p.inbox === true ? t.day === null : true) &&
          (p.area === undefined || t.area === p.area) &&
          (!ranged || inRange(isClosed(t.status) ? t.doneOn ?? t.day : t.day, p.from, p.to)) &&
          matchesFilter(t, p.filter ?? "")
        )
        return { today: yield* today, tasks: found.map(toTaskOut) }
      }),
      get_task: Effect.fn("mcp.get_task")(function*({ id }) {
        const user = yield* caller
        const task = yield* tasks.get(user.id, id)
        return { task: toTaskOut(task), events: yield* tasks.events(user.id, id) }
      }),
      create_task: Effect.fn("mcp.create_task")(function*(p) {
        const user = yield* caller
        const task = yield* tasks.create(user.id, { ...p, today: yield* today })
        return toTaskOut(task)
      }),
      update_task: Effect.fn("mcp.update_task")(function*({ id, ...patch }) {
        const user = yield* caller
        const task = yield* tasks.update(user.id, id, { ...patch, today: yield* today })
        return toTaskOut(task)
      }),
      archive_task: Effect.fn("mcp.archive_task")(function*({ id }) {
        const user = yield* caller
        yield* tasks.remove(user.id, id)
        return { archived: id }
      }),
      restore_task: Effect.fn("mcp.restore_task")(function*({ id }) {
        const user = yield* caller
        return toTaskOut(yield* tasks.restore(user.id, id))
      }),
      task_history: Effect.fn("mcp.task_history")(function*({ from, to }) {
        const user = yield* caller
        const history = yield* tasks.history(user.id, from, to)
        return { tasks: history.tasks.map(toTaskOut), events: history.events }
      }),
      list_notes: Effect.fn("mcp.list_notes")(function*(p) {
        const user = yield* caller
        const words = (p.search ?? "").toLowerCase().split(/\s+/).filter(Boolean)
        const found = (yield* notes.list(user)).filter((n) =>
          (p.from === undefined || n.date >= p.from) &&
          (p.to === undefined || n.date <= p.to) &&
          words.every((w) => n.title.toLowerCase().includes(w) || n.text.toLowerCase().includes(w))
        )
        return { notes: found.map(toNoteSummary) }
      }),
      get_note: Effect.fn("mcp.get_note")(function*({ id }) {
        const user = yield* caller
        const note = yield* notes.get(user, id)
        const linked = yield* tasks.forNote(note.id, { redactNotes: !note.canEdit })
        return { note: toNoteOut(note), tasks: linked.map(toTaskOut) }
      }),
      create_note: Effect.fn("mcp.create_note")(function*(p) {
        const user = yield* caller
        const note = yield* notes.create(user, { title: p.title, area: p.area, kind: p.kind, date: p.date ?? (yield* today), time: p.time ?? "", text: p.text })
        return toNoteOut(note)
      }),
      update_note: Effect.fn("mcp.update_note")(function*({ id, ...patch }) {
        const user = yield* caller
        return toNoteOut(yield* notes.update(user, id, patch))
      }),
      get_daily: Effect.fn("mcp.get_daily")(function*() {
        const user = yield* caller
        const all = yield* tasks.list(user.id)
        const d = yield* rituals.daily(user.id, yield* today)
        return {
          today: d.day,
          since: d.since,
          text: dailyText(d, (id) => all.find((t) => t.id === id)?.title),
          done: d.done.map(toTaskOut),
          planned: d.planned.map(toTaskOut),
          stuck: d.stuck.map((s) => ({ task: toTaskOut(s.task), since: s.since }))
        }
      }),
      add_retro_point: Effect.fn("mcp.add_retro_point")(function*(p) {
        const user = yield* caller
        return yield* points.create(user.id, { text: p.text, day: p.day ?? (yield* today) })
      }),
      get_retro: Effect.fn("mcp.get_retro")(function*(p) {
        const user = yield* caller
        const prep = yield* rituals.retro(user, yield* today, p.note)
        return {
          from: prep.from,
          to: prep.to,
          note: prep.note,
          previous: prep.previous,
          previousActions: prep.previousActions.map(toTaskOut),
          points: prep.points,
          stuck: prep.stuck.map((s) => ({ task: toTaskOut(s.task), days: s.days })),
          slipped: prep.slipped.map((s) => ({ task: toTaskOut(s.task), times: s.times })),
          dropped: prep.dropped.map(toTaskOut),
          done: prep.done
        }
      }),
      list_views: Effect.fn("mcp.list_views")(function*(p) {
        const user = yield* caller
        const all = yield* views.list(user)
        return { views: all.filter((v) => p.owner !== "me" || v.canEdit).map(toViewOut) }
      }),
      get_board: Effect.fn("mcp.get_board")(function*({ id }) {
        const user = yield* caller
        const view = yield* views.get(user, id)
        const board = yield* boardFor(view, !view.canEdit).pipe(Effect.provideService(Tasks, tasks))
        return { view: toViewOut(board.view), tasks: board.tasks.map(toTaskOut) }
      })
    })
  })
)

const bearerOf = (header: string | undefined) => /^Bearer\s+(\S+)\s*$/i.exec(header ?? "")?.[1]

// MCP clients authenticate with a personal access token, never the browser cookie.
const BearerOnly = HttpRouter.middleware<{ provides: CurrentUser }>()(
  Effect.gen(function*() {
    const tokens = yield* ApiTokens
    return (httpEffect) =>
      Effect.gen(function*() {
        const request = yield* HttpServerRequest.HttpServerRequest
        const secret = bearerOf(request.headers.authorization)
        const user = secret === undefined ? Option.none() : yield* tokens.lookup(secret)
        if (Option.isNone(user)) {
          return yield* HttpServerResponse.json(
            { message: "Send a weekboard API token as \"Authorization: Bearer wbt_…\". Create one in weekboard: account menu, API tokens." },
            { status: 401, headers: { "www-authenticate": "Bearer realm=\"weekboard\"" } }
          ).pipe(Effect.orDie)
        }
        return yield* Effect.provideService(httpEffect, CurrentUser, user.value)
      })
  })
).layer

export const McpRoutes = Layer.unwrap(
  Effect.gen(function*() {
    const config = yield* AppConfig
    return McpServer.toolkit(WeekboardTools).pipe(
      Layer.provide(WeekboardToolsLive),
      Layer.provideMerge(
        McpServer.layerHttp({
          name: "weekboard",
          version: config.version,
          instructions: INSTRUCTIONS,
          websiteUrl: config.publicUrl,
          path: MCP_PATH,
          protocols: [McpProtocol.v2025_11_25, McpProtocol.v2025_06_18, McpProtocol.v2025_03_26]
        })
      ),
      Layer.provide(BearerOnly)
    )
  })
)
