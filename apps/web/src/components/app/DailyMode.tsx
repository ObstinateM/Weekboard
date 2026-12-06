import { Briefcase, Copy, X } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import { toast } from "sonner"
import { dailyText, relativeDay, shortDay, stuckDetail, type Task } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { CodeText } from "./CodeText"
import { Hint } from "./Keys"
import { STATUS_META, StatusGlyph } from "./status"
import { useAllTasks, useDaily } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { useToday } from "@/lib/today"
import { cn } from "@/lib/utils"

const carried = (slip: number) => (slip === 1 ? "carried over once" : `carried over ${slip} times`)

/** The daily stand-up, full screen and read-only over any view: D opens and closes it, Esc leaves. Always work. */
export function DailyMode() {
  const open = useUi((s) => s.daily)
  const setDaily = useUi((s) => s.setDaily)
  const today = useToday()
  const { data: daily } = useDaily(open)
  const { data: tasks = [] } = useAllTasks()
  const [copied, setCopied] = useState<string | null>(null)
  useEffect(() => {
    if (!open) setCopied(null)
  }, [open])
  if (!open) return null

  const titleOf = (id: string) => tasks.find((t) => t.id === id)?.title
  const copy = () => {
    if (!daily) return
    const text = dailyText(daily, titleOf)
    setCopied(text)
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied, ready to paste"),
      () => toast("Your browser kept the clipboard closed: copy the text below")
    )
  }

  return (
    <div role="dialog" aria-label="daily" className="fixed inset-0 z-40 animate-in overflow-auto bg-background p-6 duration-200 fade-in sm:p-10">
      <div className="mb-10 flex flex-wrap items-end gap-x-10 gap-y-4">
        <div>
          <p className="flex items-center gap-1.5 text-muted-foreground">
            {shortDay(today)} · <Briefcase className="size-3.5" /> work only
          </p>
          <h1 className="text-[2.4rem] leading-none font-bold tracking-tight">
            My daily<span className="animate-caret text-primary">_</span>
          </h1>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" onClick={copy} disabled={!daily}>
            <Copy /> Copy as text
          </Button>
          <Button variant="outline" onClick={() => setDaily(false)}>
            <X /> Exit <Hint>esc</Hint>
          </Button>
        </div>
      </div>

      {daily ? (
        <div className="grid gap-x-12 gap-y-10 lg:grid-cols-3">
          <Column title="Done" subtitle={daily.since ? `since ${relativeDay(daily.since, today)}` : "nothing finished before today"} count={daily.done.length} tone="text-st-done">
            {daily.done.map((t) => (
              <Row key={t.id} task={t} meta={t.doneOn === today ? "this morning" : relativeDay(t.doneOn, today)} />
            ))}
            {daily.done.length === 0 && <Nothing>Nothing finished since then</Nothing>}
          </Column>
          <Column title="Today" subtitle="in progress first" count={daily.planned.length} tone="text-st-doing">
            {daily.planned.map((t) => (
              <Row key={t.id} task={t} meta={t.status === "doing" ? "In progress" : t.slip > 0 ? carried(t.slip) : "To do"} />
            ))}
            {daily.planned.length === 0 && <Nothing>Nothing planned for today</Nothing>}
          </Column>
          <Column title="Blocked or waiting" subtitle="and on whom" count={daily.stuck.length} tone="text-st-blocked">
            {daily.stuck.map(({ task, since }) => (
              <Row key={task.id} task={task} meta={stuckDetail(task, since, today, titleOf)} metaClass={STATUS_META[task.status].text} />
            ))}
            {daily.stuck.length === 0 && <Nothing>Nothing in the way</Nothing>}
          </Column>
        </div>
      ) : (
        <div className="grid gap-12 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      )}

      {copied !== null && (
        <section className="mt-12 max-w-2xl">
          <h2 className="label rule mb-2">What Copy put on your clipboard</h2>
          <pre aria-label="daily as text" className="rounded-md border border-border bg-card p-4 text-[0.9rem] leading-relaxed whitespace-pre-wrap select-all">
            {copied}
          </pre>
        </section>
      )}
    </div>
  )
}

function Column({ title, subtitle, count, tone, children }: { title: string; subtitle: string; count: number; tone: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <header className="mb-4 flex items-baseline gap-3 border-b border-border pb-2">
        <h2 className="text-[1.5rem] font-bold">{title}</h2>
        <span className="text-muted-foreground">{subtitle}</span>
        <span className={cn("ml-auto text-[1.8rem] leading-none font-bold", tone)}>{count}</span>
      </header>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  )
}

function Row({ task, meta, metaClass }: { task: Task; meta: string; metaClass?: string }) {
  return (
    <li className="flex animate-rise items-start gap-2 text-[1.2rem] leading-snug">
      <StatusGlyph status={task.status} className="animate-none" />
      <span className="min-w-0">
        <CodeText text={task.title} />
        <span className={cn("block text-[0.95rem] text-muted-foreground", metaClass)}>
          {meta}
          {task.tags.length > 0 && <span className="text-primary"> · {task.tags.join(" ")}</span>}
        </span>
      </span>
    </li>
  )
}

function Nothing({ children }: { children: ReactNode }) {
  return <li className="text-[1.05rem] text-muted-foreground">{children}</li>
}
