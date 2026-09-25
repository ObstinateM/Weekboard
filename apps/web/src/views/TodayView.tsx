import { ChevronRight, Plus } from "lucide-react"
import { useMemo } from "react"
import { Link } from "wouter"
import { addDays, isClosed, matchesFilter, parseNote, shortDay, type Task, weekday, WEEKDAYS } from "@weekboard/domain"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { DropZone } from "@/components/app/DropZone"
import { TaskCard } from "@/components/app/TaskCard"
import { useNewNote } from "@/hooks/useNewNote"
import { useMe, useNotes, useTaskActions, useTasks } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"
import { CodeText } from "@/components/app/CodeText"

const RANK: Record<string, number> = { doing: 0, todo: 1, blocked: 2, waiting: 3, done: 4, dropped: 5 }
const byRank = (a: Task, b: Task) => RANK[a.status]! - RANK[b.status]! || b.slip - a.slip || a.createdAt.localeCompare(b.createdAt)

export function TodayView() {
  const { data: tasks, isPending } = useTasks()
  const { data: notes = [] } = useNotes()
  const { data: me } = useMe()
  const filter = useUi((s) => s.filter)
  const selected = useUi((s) => s.selected)
  const capture = useUi((s) => s.capture)
  const actions = useTaskActions()
  const newNote = useNewNote()
  const { today } = actions
  const all = tasks ?? []

  const vis = useMemo(() => all.filter((t) => matchesFilter(t, filter)), [all, filter])
  const tray = me?.carryMode === "tray"
  const slipped = vis.filter((t) => t.day !== null && t.day < today && !isClosed(t.status)).sort(byRank)
  const inbox = vis.filter((t) => t.day === null && !isClosed(t.status)).sort(byRank)
  const todayOpen = vis.filter((t) => (t.day === today || (!tray && t.day !== null && t.day < today)) && !isClosed(t.status)).sort(byRank)
  const todayDone = vis.filter((t) => t.status === "done" && (t.doneOn === today || t.day === today))
  const meetings = notes.filter((n) => n.date === today).sort((a, b) => a.time.localeCompare(b.time))
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1))
  const lastDay = days[days.length - 1]!
  const later = vis.filter((t) => t.day !== null && t.day > lastDay && !isClosed(t.status)).sort((a, b) => (a.day ?? "").localeCompare(b.day ?? ""))

  if (isPending) return <LoadingColumns />

  const planned = todayOpen.length + todayDone.length
  // Inbox and upcoming recede so today leads, and come back while they hold the selection, the pointer or focus.
  const inInbox = inbox.some((t) => t.id === selected)
  const inUpcoming = !inInbox && vis.some((t) => t.id === selected && t.day !== null && t.day > today)
  const recede = (holdsSelection: boolean) =>
    cn("transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100", !holdsSelection && "opacity-60")

  const card = (t: Task, showDay = false) => <TaskCard key={t.id} task={t} all={all} showDay={showDay} />

  return (
    <div className="grid items-start gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.35fr)_minmax(0,1fr)] md:grid-cols-2">
      <DropZone
        onDropTask={(id) => actions.setDay(id, null)}
        data-col="inbox"
        data-receded={!inInbox}
        className={cn("order-2 rounded-lg p-2 md:order-1", recede(inInbox))}
        aria-label="inbox"
      >
        <ColumnHeader title="inbox" count={inbox.length} />
        {inbox.length > 0 ? (
          <div className="flex flex-col gap-1">{inbox.map((t) => card(t))}</div>
        ) : (
          <Hint>no undated tasks</Hint>
        )}
      </DropZone>

      <DropZone
        onDropTask={(id) => actions.setDay(id, today)}
        data-col="today"
        className="order-1 rounded-lg border border-primary/25 bg-card p-3 md:order-2 md:col-span-2 lg:col-span-1"
        aria-label="today"
      >
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[1.6rem] leading-none font-bold tracking-tight">
            today<span className="animate-caret text-primary">_</span>
          </h1>
          <span className="text-muted-foreground">{shortDay(today)}</span>
          <span className="ml-auto text-[0.85rem] text-muted-foreground">
            {todayOpen.length} open · {todayDone.length} done
          </span>
          <Progress value={planned > 0 ? (todayDone.length / planned) * 100 : 0} aria-label="done today" className="mt-1.5 h-1 bg-border/70" />
        </div>

        {tray && slipped.length > 0 && (
          <Alert className="mb-3 animate-rise border-st-waiting/50 bg-st-waiting/5">
            <AlertTitle className="text-st-waiting">
              {slipped.length} slipped from earlier days
            </AlertTitle>
            <AlertDescription className="w-full">
              <ul className="mt-1 flex w-full flex-col">
                {slipped.map((t) => (
                  <li key={t.id} className="group/slip flex flex-col gap-1 border-t border-st-waiting/20 py-2 first:border-none">
                    <span className="flex items-baseline gap-2 text-foreground">
                      <span className="min-w-0 flex-1"><CodeText text={t.title} /></span>
                      <span className="shrink-0 text-[0.8rem] text-muted-foreground">{shortDay(t.day!)}</span>
                    </span>
                    <span className="flex gap-1">
                      <Button size="xs" variant="outline" onClick={() => actions.setDay(t.id, today, { carried: true })}>
                        today
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => actions.setDay(t.id, addDays(today, 1), { carried: true })}>
                        tomorrow
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => actions.setDay(t.id, null)}>
                        inbox
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => actions.setStatus(t.id, "dropped")}>
                        drop
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {todayOpen.length > 0 ? (
          <div data-col="today-open" className="flex flex-col gap-1">{todayOpen.map((t) => card(t))}</div>
        ) : (
          <Empty className="border-none p-6">
            <EmptyHeader>
              <EmptyTitle className="text-[1.1rem]">nothing left for today</EmptyTitle>
              <EmptyDescription>
                pull something in with <Kbd>t</Kbd> or add one with <Kbd>c</Kbd>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        <h2 className="label rule mt-5 mb-1.5">meetings</h2>
        <div className="flex flex-col gap-1">
          {meetings.map((n) => {
            const p = parseNote(n.text, n.date)
            return (
              <Link
                key={n.id}
                href={`/notes/${n.id}`}
                className="group/meet flex items-center gap-3 rounded-md border border-transparent px-2 py-1.5 transition-colors hover:border-border hover:bg-card"
              >
                <span className="w-11 shrink-0 text-muted-foreground">{n.time}</span>
                <span className="min-w-0 flex-1 truncate">{n.title || "untitled"}</span>
                <span className="text-[0.8rem] text-muted-foreground">
                  {p.actions.length} action{p.actions.length === 1 ? "" : "s"}
                </span>
                <ChevronRight className="size-4 -translate-x-1 text-muted-foreground opacity-0 transition-all group-hover/meet:translate-x-0 group-hover/meet:opacity-100" />
              </Link>
            )
          })}
          <Button variant="ghost" size="sm" className="justify-start text-muted-foreground" onClick={newNote}>
            <Plus /> meeting note <Kbd className="ml-1">n</Kbd>
          </Button>
        </div>

        {todayDone.length > 0 && (
          <Collapsible defaultOpen className="mt-4">
            <CollapsibleTrigger className="label rule group/done w-full text-left">
              <ChevronRight className="size-3.5 transition-transform group-data-[state=open]/done:rotate-90" /> done · {todayDone.length}
            </CollapsibleTrigger>
            <CollapsibleContent data-col="done" className="mt-1.5 flex flex-col gap-1">{todayDone.map((t) => card(t))}</CollapsibleContent>
          </Collapsible>
        )}
      </DropZone>

      <section data-receded={!inUpcoming} className={cn("order-3 flex flex-col gap-1", recede(inUpcoming))} aria-label="upcoming">
        <ColumnHeader title="upcoming" />
        {days.map((d, i) => {
          const list = vis.filter((t) => t.day === d && t.status !== "dropped").sort(byRank)
          const weekend = weekday(d) === 0 || weekday(d) === 6
          return (
            <DropZone key={d} as="div" data-col={d} onDropTask={(id) => actions.setDay(id, d)} className="group/day rounded-lg p-2">
              <h3 className={cn("mb-1 flex items-baseline gap-2", weekend && list.length === 0 && "opacity-50")}>
                <span className="font-bold">{i === 0 ? "tomorrow" : WEEKDAYS[weekday(d)]}</span>
                <span className="text-[0.85rem] text-muted-foreground">{shortDay(d).slice(4)}</span>
                <button
                  type="button"
                  onClick={() => capture(`^${d} `)}
                  className="ml-auto text-[0.8rem] text-muted-foreground opacity-0 transition-opacity group-hover/day:opacity-100 hover:text-primary"
                >
                  + add
                </button>
              </h3>
              {list.length > 0 ? <div className="flex flex-col gap-1">{list.map((t) => card(t))}</div> : <Hint>{weekend ? "weekend" : "—"}</Hint>}
            </DropZone>
          )
        })}
        <DropZone as="div" data-col="later" onDropTask={(id) => actions.setDay(id, addDays(today, 14))} className="rounded-lg p-2">
          <h3 className="mb-1 font-bold">later</h3>
          {later.length > 0 ? <div className="flex flex-col gap-1">{later.map((t) => card(t, true))}</div> : <Hint>nothing further out</Hint>}
        </DropZone>
      </section>
    </div>
  )
}

function ColumnHeader({ title, count }: { title: string; count?: number }) {
  return (
    <div className="mb-2 flex items-baseline gap-2 px-1">
      <h2 className="label">{title}</h2>
      {count !== undefined && <span className="text-[0.85rem] text-muted-foreground">{count}</span>}
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-1 text-[0.85rem] text-muted-foreground/70">{children}</p>
}

function LoadingColumns() {
  return (
    <div className="grid gap-5 p-6 lg:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-20" />
          {[0, 1, 2, 3].map((j) => (
            <Skeleton key={j} className="h-10 w-full" />
          ))}
        </div>
      ))}
    </div>
  )
}
