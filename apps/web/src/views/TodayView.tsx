import { ChevronRight, Plus } from "lucide-react"
import { type ReactNode, useMemo } from "react"
import { Link } from "wouter"
import { addDays, isClosed, matchesFilter, parseNote, shortDay, type Task, weekday } from "@weekboard/domain"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { AreaDot } from "@/components/app/Area"
import { CodeText } from "@/components/app/CodeText"
import { DropZone } from "@/components/app/DropZone"
import { Hint } from "@/components/app/Keys"
import { TaskCard } from "@/components/app/TaskCard"
import { TaskMenuButton } from "@/components/app/TaskMenu"
import { useNewNote } from "@/hooks/useNewNote"
import { useMe, useNotes, useTaskActions, useTasks } from "@/lib/queries"
import { useShownArea, useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

const RANK: Record<string, number> = { doing: 0, todo: 1, blocked: 2, waiting: 3, done: 4, dropped: 5 }
const byRank = (a: Task, b: Task) => RANK[a.status]! - RANK[b.status]! || b.slip - a.slip || a.createdAt.localeCompare(b.createdAt)

const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const
const longDay = (k: string) => `${FULL_DAYS[weekday(k)]} ${shortDay(k).slice(4)}`

// Today leads with what is started, then what is left, then what waits on someone else. Inbox, meetings and the
// days ahead sit quietly on the side.
export function TodayView() {
  const { data: tasks, isPending } = useTasks()
  const { data: notes = [] } = useNotes()
  const { data: me } = useMe()
  const filter = useUi((s) => s.filter)
  const capture = useUi((s) => s.capture)
  const actions = useTaskActions()
  const newNote = useNewNote()
  const showArea = useShownArea() === "all"
  const { today } = actions
  const all = tasks ?? []

  const vis = useMemo(() => all.filter((t) => matchesFilter(t, filter)), [all, filter])
  const tray = me?.carryMode === "tray"
  const slipped = vis.filter((t) => t.day !== null && t.day < today && !isClosed(t.status)).sort(byRank)
  const inbox = vis.filter((t) => t.day === null && !isClosed(t.status)).sort(byRank)
  const todayOpen = vis.filter((t) => (t.day === today || (!tray && t.day !== null && t.day < today)) && !isClosed(t.status)).sort(byRank)
  const doing = todayOpen.filter((t) => t.status === "doing")
  const todo = todayOpen.filter((t) => t.status === "todo")
  const parked = todayOpen.filter((t) => t.status === "waiting" || t.status === "blocked")
  const todayDone = vis.filter((t) => t.status === "done" && (t.doneOn === today || t.day === today))
  const meetings = notes.filter((n) => n.date === today).sort((a, b) => a.time.localeCompare(b.time))
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1))
  const lastDay = days[days.length - 1]!
  const later = vis.filter((t) => t.day !== null && t.day > lastDay && !isClosed(t.status)).sort((a, b) => (a.day ?? "").localeCompare(b.day ?? ""))
  const total = todayOpen.length + todayDone.length

  if (isPending) return <Loading />

  const row = (t: Task) => <TaskCard key={t.id} task={t} all={all} variant="row" />
  const side = (t: Task, showDay = false) => <TaskCard key={t.id} task={t} all={all} variant="row" dense showDay={showDay} />

  return (
    <div className="mx-auto grid max-w-6xl items-start gap-x-10 gap-y-8 p-4 sm:p-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      <DropZone onDropTask={(id) => actions.setDay(id, today)} data-col="today" className="min-w-0 rounded-lg" aria-label="today">
        <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
          <h1 className="text-[1.8rem] leading-none font-bold tracking-tight">Today</h1>
          <span className="text-muted-foreground">{longDay(today)}</span>
          {total > 0 && (
            <span className="ml-auto flex items-center gap-2 text-[0.9rem] text-muted-foreground">
              {todayDone.length} of {total} done
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-border">
                <span className="block h-full rounded-full bg-st-done transition-[width]" style={{ width: `${(todayDone.length / total) * 100}%` }} />
              </span>
            </span>
          )}
        </div>

        {tray && slipped.length > 0 && (
          <Alert className="mb-5 animate-rise border-st-waiting/50 bg-st-waiting/5">
            <AlertTitle className="text-st-waiting">
              {slipped.length} left over from earlier days
            </AlertTitle>
            <AlertDescription className="w-full">
              <ul className="mt-1 flex w-full flex-col">
                {slipped.map((t) => (
                  <li key={t.id} className="flex flex-col gap-1 border-t border-st-waiting/20 py-2 first:border-none">
                    <span className="flex items-baseline gap-2 text-foreground">
                      <span className="min-w-0 flex-1"><CodeText text={t.title} /></span>
                      <span className="shrink-0 text-[0.8rem] text-muted-foreground">{shortDay(t.day!)}</span>
                    </span>
                    <span className="flex gap-1">
                      <Button size="xs" variant="outline" onClick={() => actions.setDay(t.id, today, { carried: true })}>
                        Today
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => actions.setDay(t.id, addDays(today, 1), { carried: true })}>
                        Tomorrow
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => actions.setDay(t.id, null)}>
                        Inbox
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => actions.setStatus(t.id, "dropped")}>
                        Drop
                      </Button>
                      <TaskMenuButton task={t} className="ml-auto" />
                    </span>
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {todayOpen.length === 0 ? (
          <Empty className="border-none p-6">
            <EmptyHeader>
              <EmptyTitle className="text-[1.1rem]">Nothing left for today</EmptyTitle>
              <EmptyDescription>
                Plan something from the inbox, or add a task. <Hint>c</Hint>
              </EmptyDescription>
            </EmptyHeader>
            <Button onClick={() => capture(`^${today} `)}>
              <Plus /> Add a task for today
            </Button>
          </Empty>
        ) : (
          <div className="flex flex-col gap-6">
            {doing.length > 0 && (
              <Group title="In progress" count={doing.length} col="today-doing" tone="text-st-doing">
                {doing.map(row)}
              </Group>
            )}
            <Group
              title="To do"
              count={todo.length}
              col="today-open"
              hint={doing.length === 0 && todo.length > 1 ? "Press start on a task to keep it at the top." : undefined}
            >
              {todo.map(row)}
              {todo.length === 0 && <p className="px-2 py-1 text-muted-foreground">Nothing else planned.</p>}
            </Group>
            {parked.length > 0 && (
              <Group title="Waiting or blocked" count={parked.length} col="today-waiting" className="opacity-75 transition-opacity hover:opacity-100 focus-within:opacity-100">
                {parked.map(row)}
              </Group>
            )}
          </div>
        )}

        {todayDone.length > 0 && (
          <Collapsible className="mt-6">
            <CollapsibleTrigger className="group/done flex w-full items-center gap-1.5 px-1 text-left text-[0.95rem] font-bold text-muted-foreground">
              <ChevronRight className="size-4 transition-transform group-data-[state=open]/done:rotate-90" /> Done today · {todayDone.length}
            </CollapsibleTrigger>
            <CollapsibleContent data-col="done" className="mt-1.5 flex flex-col">{todayDone.map(row)}</CollapsibleContent>
          </Collapsible>
        )}
      </DropZone>

      <aside aria-label="side" className="flex flex-col gap-6 text-[0.95rem] xl:sticky xl:top-16">
        <section aria-label="meetings">
          <SideHeader title="Meetings today" />
          {meetings.map((n) => {
            const p = parseNote(n.text, n.date)
            return (
              <Link key={n.id} href={`/notes/${n.id}`} className="flex items-center gap-2.5 rounded-md px-2 py-1 transition-colors hover:bg-card">
                <span className="w-11 shrink-0 text-muted-foreground">{n.time}</span>
                {showArea && <AreaDot area={n.area} />}
                <span className="min-w-0 flex-1 truncate">{n.title || "Untitled"}</span>
                {p.actions.length > 0 && <span className="text-[0.8rem] text-muted-foreground">{p.actions.length}</span>}
              </Link>
            )
          })}
          <Button variant="ghost" size="sm" className="justify-start text-muted-foreground" onClick={newNote}>
            <Plus /> Meeting note <Hint className="ml-1">n</Hint>
          </Button>
        </section>

        <DropZone onDropTask={(id) => actions.setDay(id, null)} data-col="inbox" className="rounded-lg" aria-label="inbox">
          <SideHeader title="Inbox" sub="no date yet" count={inbox.length} onAdd={() => capture()} />
          {inbox.length > 0 ? <div className="flex flex-col">{inbox.map((t) => side(t))}</div> : <Muted>Nothing waiting for a date.</Muted>}
        </DropZone>

        <section aria-label="coming up" className="flex flex-col gap-2">
          <SideHeader title="Coming up" />
          {days.map((d, i) => {
            const list = vis.filter((t) => t.day === d && t.status !== "dropped").sort(byRank)
            return (
              <DropZone key={d} as="div" data-col={d} onDropTask={(id) => actions.setDay(id, d)} className="group/day rounded-md">
                <h3 className={cn("flex items-baseline gap-2 px-1", list.length === 0 && "text-muted-foreground/70")}>
                  <span className={cn("text-[0.85rem]", list.length > 0 && "font-bold")}>{i === 0 ? "Tomorrow" : FULL_DAYS[weekday(d)]}</span>
                  <span className="text-[0.8rem] text-muted-foreground">{shortDay(d).slice(4)}</span>
                  <button
                    type="button"
                    onClick={() => capture(`^${d} `)}
                    className="ml-auto text-[0.8rem] text-muted-foreground opacity-0 transition-opacity group-hover/day:opacity-100 hover:text-primary focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    + add
                  </button>
                </h3>
                {list.length > 0 && <div className="flex flex-col">{list.map((t) => side(t))}</div>}
              </DropZone>
            )
          })}
          <DropZone as="div" data-col="later" onDropTask={(id) => actions.setDay(id, addDays(today, 14))} className="rounded-md">
            <h3 className="px-1 text-[0.85rem] font-bold">Later</h3>
            {later.length > 0 ? <div className="flex flex-col">{later.map((t) => side(t, true))}</div> : <Muted>Nothing further out.</Muted>}
          </DropZone>
        </section>
      </aside>
    </div>
  )
}

function Group({ title, count, col, tone, hint, className, children }: { title: string; count: number; col: string; tone?: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={className}>
      <h2 className={cn("mb-1 flex items-baseline gap-2 px-1 text-[0.95rem] font-bold text-muted-foreground", tone)}>
        {title} <span className="font-normal text-muted-foreground">{count}</span>
      </h2>
      {hint && <p className="mb-1 px-1 text-[0.85rem] text-muted-foreground">{hint}</p>}
      <div data-col={col} className="flex flex-col">
        {children}
      </div>
    </section>
  )
}

function SideHeader({ title, sub, count, onAdd }: { title: string; sub?: string; count?: number; onAdd?: () => void }) {
  return (
    <div className="mb-1 flex items-baseline gap-2 px-1">
      <h2 className="text-[0.85rem] font-bold text-muted-foreground">{title}</h2>
      {count !== undefined && <span className="text-[0.8rem] text-muted-foreground">{count}</span>}
      {sub && <span className="text-[0.8rem] text-muted-foreground/80">· {sub}</span>}
      {onAdd && (
        <button type="button" onClick={onAdd} className="ml-auto text-[0.8rem] text-muted-foreground hover:text-primary">
          + add
        </button>
      )}
    </div>
  )
}

function Muted({ children }: { children: ReactNode }) {
  return <p className="px-2 py-1 text-[0.85rem] text-muted-foreground/70">{children}</p>
}

function Loading() {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 p-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-2">
          <Skeleton className="h-6 w-28" />
          {[0, 1, 2, 3].map((j) => (
            <Skeleton key={j} className="h-10 w-full" />
          ))}
        </div>
      ))}
    </div>
  )
}

