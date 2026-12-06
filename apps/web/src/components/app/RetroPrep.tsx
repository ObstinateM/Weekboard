import { ArrowRight, Check, Lock, Plus, X } from "lucide-react"
import type { ReactNode } from "react"
import { Link } from "wouter"
import { type Note, NOTE_KINDS, type NoteKind, rangePeriod, relativeDay, type RetroPoint, shortDay, stuckOn, type Task } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CodeText } from "./CodeText"
import { STATUS_LABEL, STATUS_META, StatusGlyph } from "./status"
import { historyHref } from "@/lib/period"
import { useAllTasks, useRetroPointActions, useRetroPrep } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { useToday } from "@/lib/today"
import { cn } from "@/lib/utils"

const KIND_LABEL: Record<NoteKind, string> = { meeting: "Meeting", retro: "Retro" }

export function KindToggle({ value, onChange }: { value: NoteKind; onChange: (kind: NoteKind) => void }) {
  return (
    <div role="radiogroup" aria-label="note type" className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5">
      {NOTE_KINDS.map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => value !== k && onChange(k)}
          className={cn(
            "inline-flex h-6 items-center rounded-sm px-2 text-[0.85rem] transition-colors",
            value === k ? "bg-card font-bold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {KIND_LABEL[k]}
        </button>
      ))}
    </div>
  )
}

export function RetroBadge({ note }: { note: Note }) {
  if (note.kind !== "retro") return null
  return <span className="shrink-0 rounded-sm border border-primary/40 px-1 text-[0.7rem] leading-4 font-bold text-primary">retro</span>
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/**
 * The private prep in a retro note's side column: the previous retro's actions, the points noted during the
 * period, what got stuck, and what got done. Only the note's owner ever sees it, never a share or a public link.
 */
export function RetroPrep({ note, text, onAppend }: { note: Note; text: string; onAppend: (line: string) => void }) {
  const today = useToday()
  const { data: prep, isError } = useRetroPrep(note.id, true)
  const { data: tasks = [] } = useAllTasks()
  const points = useRetroPointActions()
  const setOverlay = useUi((s) => s.setOverlay)
  const titleOf = (id: string) => tasks.find((t) => t.id === id)?.title

  if (isError) return null
  if (!prep) return <Skeleton className="h-48" />
  const doneActions = prep.previousActions.filter((t) => t.status === "done").length

  return (
    <div aria-label="retro prep" className="flex flex-col gap-5 rounded-md border border-dashed border-border bg-background/60 p-3">
      <div>
        <p className="flex items-center gap-1.5 text-[0.8rem] text-muted-foreground">
          <Lock className="size-3" /> Your prep · only you see it, never in shares or public links
        </p>
        <p className="mt-1 font-bold">
          {shortDay(prep.from)} to {shortDay(prep.to)}
          <span className="font-normal text-muted-foreground">
            {" "}
            · {prep.previous ? `since "${prep.previous.title || "Untitled"}"` : "first retro: the two weeks before it"}
          </span>
        </p>
        <Link href={historyHref(rangePeriod(prep.from, prep.to))} className="mt-1 inline-flex items-center gap-1 text-[0.85rem] text-primary hover:underline">
          {plural(prep.done, "task")} done in the period, see them in History <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {prep.previous && (
        <section>
          <h3 className="label rule mb-2">
            Last retro's actions · {doneActions} of {prep.previousActions.length} done
          </h3>
          <ul className="flex flex-col gap-1">
            {prep.previousActions.map((t) => (
              <TaskLine key={t.id} task={t} meta={t.status === "done" ? `Done ${relativeDay(t.doneOn, today)}` : `${STATUS_LABEL[t.status]} · ${relativeDay(t.day, today)}`} />
            ))}
            {prep.previousActions.length === 0 && <li className="text-[0.85rem] text-muted-foreground">It had no actions</li>}
          </ul>
        </section>
      )}

      <section>
        <h3 className="label rule mb-2">Your points · {prep.points.length}</h3>
        <ul className="flex flex-col gap-1">
          {prep.points.map((p) => (
            <Point key={p.id} point={p} inNote={text.includes(p.text)} onAdd={() => onAppend(`- ${p.text}`)} onRemove={() => points.remove.mutate(p.id)} />
          ))}
          {prep.points.length === 0 && <li className="text-[0.85rem] text-muted-foreground">Nothing noted during the period</li>}
        </ul>
        <Button variant="ghost" size="xs" className="mt-1 text-muted-foreground" onClick={() => setOverlay("retro-point")}>
          <Plus /> New point · R
        </Button>
      </section>

      <section>
        <h3 className="label rule mb-2">What got stuck</h3>
        <div className="flex flex-col gap-3">
          <Group title="Blocked or waiting" empty="Nothing waited on anyone">
            {prep.stuck.map(({ task, days }) => {
              const on = stuckOn(task, titleOf)
              const how = days === null ? "since before this was tracked" : `${plural(days, "day")} in the period`
              return <TaskLine key={task.id} task={task} meta={`${on ? `${on}, ` : ""}${how}`} metaClass={STATUS_META[task.status].text} />
            })}
          </Group>
          <Group title="Slipped twice or more" empty="Nothing slipped twice">
            {prep.slipped.map(({ task, times }) => (
              <TaskLine key={task.id} task={task} meta={`slipped ${times} times · now ${relativeDay(task.day, today)}`} />
            ))}
          </Group>
          <Group title="Dropped" empty="Nothing dropped">
            {prep.dropped.map((t) => (
              <TaskLine key={t.id} task={t} meta={[...t.people, ...t.tags].join(" ") || "dropped"} />
            ))}
          </Group>
        </div>
      </section>
    </div>
  )
}

function Point({ point, inNote, onAdd, onRemove }: { point: RetroPoint; inNote: boolean; onAdd: () => void; onRemove: () => void }) {
  const today = useToday()
  return (
    <li className="group flex animate-rise items-start gap-1.5 rounded-md px-1.5 py-1 hover:bg-card">
      <span className="min-w-0 flex-1">
        <span className={cn(inNote && "text-muted-foreground")}>{point.text}</span>
        <span className="flex items-center gap-2 text-[0.8rem] text-muted-foreground">
          {relativeDay(point.day, today)}
          {inNote ? (
            <span className="flex items-center gap-1 text-st-done">
              <Check className="size-3.5" /> In the note
            </span>
          ) : (
            <button type="button" className="flex items-center gap-1 text-primary hover:underline" onClick={onAdd}>
              <Plus className="size-3.5" /> Add to note
            </button>
          )}
        </span>
      </span>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="delete point"
        className="shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onRemove}
      >
        <X />
      </Button>
    </li>
  )
}

function Group({ title, empty, children }: { title: string; empty: string; children: ReadonlyArray<ReactNode> }) {
  return (
    <div>
      <h4 className="mb-1 text-[0.85rem] font-bold text-muted-foreground">{title}</h4>
      <ul className="flex flex-col gap-1">{children.length > 0 ? children : <li className="text-[0.85rem] text-muted-foreground">{empty}</li>}</ul>
    </div>
  )
}

function TaskLine({ task, meta, metaClass }: { task: Task; meta: string; metaClass?: string }) {
  const open = useUi((s) => s.open)
  const closed = task.status === "done" || task.status === "dropped"
  return (
    <li>
      <button
        type="button"
        onClick={() => open(task.id)}
        className="flex w-full items-start gap-1.5 rounded-md border border-transparent px-1.5 py-1 text-left transition-colors hover:border-border hover:bg-card"
      >
        <StatusGlyph status={task.status} className="animate-none" />
        <span className="min-w-0 flex-1">
          <span className={cn("strike", closed && "text-muted-foreground")} data-on={closed}>
            <CodeText text={task.title} />
          </span>
          <span className={cn("block text-[0.8rem] text-muted-foreground", metaClass)}>{meta}</span>
        </span>
      </button>
    </li>
  )
}
