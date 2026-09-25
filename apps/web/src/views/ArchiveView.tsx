import { NotebookPen, RotateCcw, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { matchesFilter, type Note, shortDay, type Task, toDayKey } from "@weekboard/domain"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { StatusGlyph } from "@/components/app/status"
import { useArchive, useArchiveActions } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

const ago = (iso: string | null) => {
  if (!iso) return ""
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return shortDay(toDayKey(new Date(iso)))
}

export function ArchiveView() {
  const { data, isPending } = useArchive()
  const actions = useArchiveActions()
  const filter = useUi((s) => s.filter)
  const q = filter.trim().toLowerCase()
  const tasks = (data?.tasks ?? []).filter((t) => matchesFilter(t, filter))
  const notes = (data?.notes ?? []).filter((n) => !q || `${n.title} ${n.text}`.toLowerCase().includes(q))
  const total = (data?.tasks.length ?? 0) + (data?.notes.length ?? 0)

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
        <h1 className="text-[1.6rem] leading-none font-bold tracking-tight">
          archive<span className="animate-caret text-primary">_</span>
        </h1>
        <span className="text-muted-foreground">
          {total} item{total === 1 ? "" : "s"}
        </span>
        {total > 0 && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground hover:text-destructive">
                <Trash2 /> empty archive
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>delete {total} item{total === 1 ? "" : "s"} for good?</AlertDialogTitle>
                <AlertDialogDescription>archived tasks and notes are erased. this cannot be undone.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>keep them</AlertDialogCancel>
                <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => actions.empty.mutate()}>
                  delete for good
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11" />
          ))}
        </div>
      ) : total === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>nothing archived</EmptyTitle>
            <EmptyDescription>
              press <Kbd>⌫</Kbd> on a task to archive it. it waits here until you restore it or delete it for good.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Section title="tasks" count={tasks.length}>
            {tasks.map((t) => (
              <Row
                key={t.id}
                icon={<StatusGlyph status={t.status} className="animate-none" />}
                title={t.title}
                meta={<TaskMeta task={t} />}
                when={ago(t.archivedAt)}
                onRestore={() => actions.restoreTask.mutate(t.id)}
                onPurge={() => actions.purgeTask.mutate(t.id)}
              />
            ))}
          </Section>
          <Section title="notes" count={notes.length}>
            {notes.map((n) => (
              <Row
                key={n.id}
                icon={<NotebookPen className="mx-1 size-4 text-muted-foreground" />}
                title={n.title || "untitled"}
                meta={<NoteMeta note={n} />}
                when={ago(n.archivedAt)}
                onRestore={() => actions.restoreNote.mutate(n.id)}
                onPurge={() => actions.purgeNote.mutate(n.id)}
              />
            ))}
          </Section>
        </>
      )}
    </div>
  )
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null
  return (
    <section>
      <h2 className="label rule mb-1.5">
        {title} · {count}
      </h2>
      <ul className="flex flex-col">{children}</ul>
    </section>
  )
}

function TaskMeta({ task }: { task: Task }) {
  return (
    <>
      {task.tags.map((t) => (
        <span key={t} className="text-primary/80">{t}</span>
      ))}
      {task.people.map((p) => (
        <span key={p}>{p}</span>
      ))}
      {task.sourceNoteTitle && <span className="italic">from {task.sourceNoteTitle}</span>}
    </>
  )
}

function NoteMeta({ note }: { note: Note }) {
  return (
    <span>
      {shortDay(note.date)} · {note.time}
    </span>
  )
}

function Row({
  icon,
  title,
  meta,
  when,
  onRestore,
  onPurge
}: {
  icon: React.ReactNode
  title: string
  meta: React.ReactNode
  when: string
  onRestore: () => void
  onPurge: () => void
}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(false), 3000)
    return () => window.clearTimeout(t)
  }, [armed])

  return (
    <li className="group/row flex animate-rise items-center gap-2 rounded-md border border-transparent px-1.5 py-1.5 transition-colors hover:border-border hover:bg-card">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="truncate text-foreground/85">{title}</div>
        <div className="flex flex-wrap gap-x-2 text-[0.8rem] text-muted-foreground">{meta}</div>
      </div>
      <span className="shrink-0 text-[0.8rem] text-muted-foreground transition-opacity group-hover/row:opacity-0 [@media(hover:none)]:hidden">{when}</span>
      <div className="-ml-16 flex shrink-0 items-center gap-1 opacity-0 transition-all duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:ml-0 [@media(hover:none)]:opacity-100">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`restore ${title}`} onClick={onRestore}>
              <RotateCcw />
            </Button>
          </TooltipTrigger>
          <TooltipContent>restore</TooltipContent>
        </Tooltip>
        <Button
          variant="ghost"
          size="sm"
          aria-label={armed ? `confirm deleting ${title}` : `delete ${title} for good`}
          onClick={() => (armed ? onPurge() : setArmed(true))}
          className={cn("w-[5.5rem] justify-center transition-colors", armed ? "bg-destructive/15 text-destructive hover:bg-destructive/25 hover:text-destructive" : "text-muted-foreground hover:text-destructive")}
        >
          {armed ? "sure?" : <><Trash2 /> delete</>}
        </Button>
      </div>
    </li>
  )
}
