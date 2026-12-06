import { Context, Effect, Layer } from "effect"
import {
  addDays,
  Daily,
  dailyOf,
  diffDays,
  Forbidden,
  Invalid,
  isStuck,
  MAX_HISTORY_DAYS,
  type Note,
  NotFound,
  RetroNoteRef,
  retroPeriod,
  RetroPrep,
  RetroSlipped,
  RetroStuck,
  retroSummary,
  StuckTask
} from "@weekboard/domain"
import { Notes, type Viewer } from "./Notes"
import { RetroPoints } from "./RetroPoints"
import { Tasks } from "./Tasks"

const ref = (n: Note) => new RetroNoteRef({ id: n.id, title: n.title, date: n.date })

// The daily stand-up and the retro prep, shared by the web app and the MCP server. Work only, the caller's own.
export class Rituals extends Context.Service<Rituals, {
  daily(userId: string, today: string): Effect.Effect<Daily>
  retro(viewer: Viewer, today: string, noteId?: string): Effect.Effect<RetroPrep, NotFound | Forbidden | Invalid>
}>()("weekboard/Rituals") {
  static readonly layer = Layer.effect(
    Rituals,
    Effect.gen(function*() {
      const tasks = yield* Tasks
      const notes = yield* Notes
      const points = yield* RetroPoints

      const daily = Effect.fn("Rituals.daily")(function*(userId: string, today: string) {
        const all = yield* tasks.list(userId)
        const events = yield* tasks.eventsOf(userId, all.filter((t) => t.area === "work" && isStuck(t.status)).map((t) => t.id))
        const d = dailyOf(all, events, today)
        return new Daily({ day: d.day, since: d.since, done: d.done, planned: d.planned, stuck: d.stuck.map((s) => new StuckTask(s)) })
      })

      // With a note: that retro. Without: the next retro note from today on, else the sprint in progress.
      const retro = Effect.fn("Rituals.retro")(function*(viewer: Viewer, today: string, noteId?: string) {
        const retros = (yield* notes.list(viewer)).filter((n) => n.canEdit && n.kind === "retro")
        let note: Note | null = null
        if (noteId !== undefined) {
          note = yield* notes.get(viewer, noteId)
          if (!note.canEdit) return yield* new Forbidden({ message: "Only the owner of a retro sees its prep" })
          if (note.kind !== "retro") return yield* new Invalid({ message: "This note is not a retro" })
        } else {
          note = retros.filter((n) => n.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
        }
        const to = note?.date ?? today
        const previous = retros.filter((n) => n.id !== note?.id && n.date < to).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
        const period = retroPeriod(to, previous?.date ?? null)
        // History answers for a year and a bit; a retro after a longer gap looks back that far.
        const from = diffDays(period.from, to) >= MAX_HISTORY_DAYS ? addDays(to, -(MAX_HISTORY_DAYS - 1)) : period.from
        const history = yield* tasks.history(viewer.id, from, to).pipe(Effect.orDie)
        // Work stuck since before the period, with nothing logged in it, is still what got stuck.
        const known = new Set(history.tasks.map((t) => t.id))
        const stuckNow = (yield* tasks.list(viewer.id)).filter((t) => t.area === "work" && isStuck(t.status) && !known.has(t.id))
        const stuckEvents = yield* tasks.eventsOf(viewer.id, stuckNow.map((t) => t.id))
        const summary = retroSummary([...history.tasks, ...stuckNow], [...history.events, ...stuckEvents], from, to, today)
        return new RetroPrep({
          from,
          to,
          note: note ? ref(note) : null,
          previous: previous ? ref(previous) : null,
          previousActions: previous ? yield* tasks.forNote(previous.id) : [],
          points: yield* points.between(viewer.id, from, to),
          stuck: summary.stuck.map((s) => new RetroStuck(s)),
          slipped: summary.slipped.map((s) => new RetroSlipped(s)),
          dropped: summary.dropped,
          done: summary.done
        })
      })

      return Rituals.of({ daily, retro })
    })
  )
}
