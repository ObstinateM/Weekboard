import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import type { DateRange } from "react-day-picker"
import { Link, useLocation, useSearch } from "wouter"
import {
  diffDays,
  fromDayKey,
  matchesFilter,
  type Note,
  type Period,
  type PeriodSummary,
  periodFor,
  periodLabel,
  calendarWeeks,
  rangePeriod,
  relativeDay,
  shiftPeriod,
  shortDay,
  summarize,
  type Task,
  toDayKey,
  weekday,
  WEEKDAYS
} from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { TaskCard } from "@/components/app/TaskCard"
import { historyHref, periodFromSearch } from "@/lib/period"
import { useHistory, useNotes, useTaskPool } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { useToday } from "@/lib/today"
import { cn } from "@/lib/utils"

type Summary = PeriodSummary<Task, Note>

const HEAT = ["bg-muted/40", "bg-st-done/15", "bg-st-done/30", "bg-st-done/55", "bg-st-done/80 text-primary-foreground"] as const
const heat = (done: number, max: number) => (done === 0 ? 0 : Math.min(4, Math.ceil((done / Math.max(max, 1)) * 4)))
const UNIT_LABEL = { day: "Day", week: "Week", month: "Month" } as const
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const

export function HistoryView() {
  const today = useToday()
  const search = useSearch()
  const [, navigate] = useLocation()
  const period = periodFromSearch(search, today)
  // A single day is read out of its month, so the calendar beside it comes from the same request.
  const loaded = period.unit === "day" ? periodFor("month", period.from) : period
  const { data: history, isPending } = useHistory(loaded.from, loaded.to)
  const { data: notes = [] } = useNotes()
  const pool = useTaskPool()
  const filter = useUi((s) => s.filter)

  const summary = useMemo(
    () => summarize((history?.tasks ?? []).filter((t) => matchesFilter(t, filter)), history?.events ?? [], notes, loaded, today),
    [history, notes, filter, loaded.from, loaded.to, today]
  )
  const go = (p: Period) => navigate(historyHref(p))

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-[1.6rem] leading-none font-bold tracking-tight">
          History<span className="animate-caret text-primary">_</span>
        </h1>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" aria-label="previous period" onClick={() => go(shiftPeriod(period, -1))}>
            <ChevronLeft />
          </Button>
          <span className="min-w-[9ch] text-center font-bold" aria-live="polite">
            {period.unit === "day" ? relativeDay(period.from, today) : periodLabel(period)}
          </span>
          <Button variant="ghost" size="icon-sm" aria-label="next period" onClick={() => go(shiftPeriod(period, 1))}>
            <ChevronRight />
          </Button>
          <span className="hidden text-[0.8rem] text-muted-foreground md:inline">
            <Kbd>[</Kbd> <Kbd>]</Kbd>
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            value={period.unit}
            onValueChange={(v) => v && v !== "range" && go(periodFor(v as "day" | "week" | "month", period.unit === "day" ? period.from : clampToToday(period, today)))}
            variant="outline"
            size="sm"
            aria-label="period"
          >
            {(["day", "week", "month"] as const).map((u) => (
              <ToggleGroupItem key={u} value={u} className="px-3">
                {UNIT_LABEL[u]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <RangePicker period={period} onPick={go} />
          <Button variant="ghost" size="sm" onClick={() => go(periodFor(period.unit === "range" ? "month" : period.unit, today))}>
            Now
          </Button>
        </div>
      </div>

      {isPending ? (
        <Loading />
      ) : period.unit === "day" ? (
        <DayDetail day={period.from} summary={summary} month={loaded} pool={pool} today={today} onPick={go} />
      ) : (
        <PeriodDetail period={period} summary={summary} pool={pool} today={today} onPick={go} />
      )}
    </div>
  )
}

// Switching from a past month to "week" lands on that month's last week, not on today's.
const clampToToday = (p: Period, today: string) => (today >= p.from && today <= p.to ? today : p.to < today ? p.to : p.from)

function RangePicker({ period, onPick }: { period: Period; onPick: (p: Period) => void }) {
  const [open, setOpen] = useState(false)
  const [range, setRange] = useState<DateRange | undefined>()
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setRange(period.unit === "range" ? { from: fromDayKey(period.from), to: fromDayKey(period.to) } : undefined)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant={period.unit === "range" ? "secondary" : "outline"} size="sm" className="gap-1.5">
          <CalendarRange /> Range
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <Calendar
          mode="range"
          weekStartsOn={1}
          numberOfMonths={2}
          defaultMonth={fromDayKey(period.from)}
          selected={range}
          onSelect={setRange}
        />
        <div className="flex items-center justify-end gap-2 border-t border-border p-2">
          <span className="mr-auto px-1 text-[0.8rem] text-muted-foreground">
            {range?.from && range.to ? `${diffDays(toDayKey(range.from), toDayKey(range.to)) + 1} days` : "Pick a start and an end"}
          </span>
          <Button
            size="sm"
            disabled={!range?.from || !range.to}
            onClick={() => {
              onPick(rangePeriod(toDayKey(range!.from!), toDayKey(range!.to!)))
              setOpen(false)
            }}
          >
            Show
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function PeriodDetail({ period, summary, pool, today, onPick }: { period: Period; summary: Summary; pool: ReadonlyArray<Task>; today: string; onPick: (p: Period) => void }) {
  const active = [...summary.days].filter(([, r]) => r.done.length + r.dropped.length + r.slipped.length + r.notes.length > 0).reverse()
  const leftOpen = [...new Set([...summary.days].flatMap(([d, r]) => (d < today ? [...r.slipped, ...r.open] : [])))]
  const dropped = [...summary.days].flatMap(([, r]) => r.dropped)
  const pastDays = Math.max(0, Math.min(diffDays(period.from, today) + 1, diffDays(period.from, period.to) + 1))

  return (
    <>
      <Stats summary={summary} pastDays={pastDays} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Heatmap period={period} summary={summary} today={today} onPick={(d) => onPick(periodFor("day", d))} />
          <section aria-label="done by day">
            <h2 className="label rule mb-1.5">Done by day</h2>
            {active.length === 0 ? (
              <Hint>Nothing closed in this period</Hint>
            ) : (
              <div className="flex flex-col gap-4">
                {active.map(([day, rec]) => (
                  <div key={day} data-col={`history-${day}`}>
                    <Link href={historyHref(periodFor("day", day))} className="mb-1 flex items-baseline gap-2 px-1 hover:text-primary">
                      <span className="font-bold">{relativeDay(day, today)}</span>
                      {relativeDay(day, today) !== shortDay(day) && <span className="text-[0.85rem] text-muted-foreground">{shortDay(day)}</span>}
                      <span className="ml-auto text-[0.8rem] text-muted-foreground">
                        {[rec.done.length && `${rec.done.length} done`, rec.slipped.length && `${rec.slipped.length} left open`, rec.dropped.length && `${rec.dropped.length} dropped`, rec.notes.length && `${rec.notes.length} meeting${rec.notes.length > 1 ? "s" : ""}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </Link>
                    <div className="flex flex-col gap-1">
                      {rec.done.map((t) => (
                        <TaskCard key={t.id} task={t} all={pool} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
        <aside className="flex flex-col gap-6">
          <Breakdown title="Projects" label="projects" rows={summary.tags} total={summary.done} empty="No tags on the work done" />
          <Breakdown title="People" label="people" rows={summary.people} total={summary.done} empty="Nobody mentioned" />
          {leftOpen.length > 0 && (
            <section data-col="history-open" aria-label="left open">
              <h2 className="label rule mb-1.5">Left open · {leftOpen.length}</h2>
              <div className="flex flex-col gap-1">
                {leftOpen.map((t) => (
                  <TaskCard key={t.id} task={t} all={pool} showDay />
                ))}
              </div>
            </section>
          )}
          {dropped.length > 0 && (
            <section data-col="history-dropped" aria-label="dropped">
              <h2 className="label rule mb-1.5">Dropped · {dropped.length}</h2>
              <div className="flex flex-col gap-1">
                {dropped.map((t) => (
                  <TaskCard key={t.id} task={t} all={pool} showDay dim />
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  )
}

function DayDetail({ day, summary, month, pool, today, onPick }: { day: string; summary: Summary; month: Period; pool: ReadonlyArray<Task>; today: string; onPick: (p: Period) => void }) {
  const rec = summary.days.get(day)!
  // A past day shows what was planned for it and not done, whether it is still sitting there or moved on since.
  const open = day < today ? [...rec.slipped, ...rec.open] : rec.open
  const nothing = rec.done.length + open.length + rec.dropped.length + rec.notes.length === 0
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section className="rounded-lg border border-border bg-card/40 p-3" aria-label={shortDay(day)}>
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-[1.3rem] leading-none font-bold tracking-tight">{WEEKDAYS[weekday(day)]}</h2>
          <span className="text-muted-foreground">{shortDay(day).slice(4)} {day.slice(0, 4)}</span>
          <span className="ml-auto text-[0.85rem] text-muted-foreground">
            {rec.done.length} done · {open.length} {day < today ? "left open" : "open"} · {rec.notes.length} meeting{rec.notes.length === 1 ? "" : "s"}
          </span>
        </div>
        {nothing ? (
          <Empty className="border-none p-6">
            <EmptyHeader>
              <EmptyTitle className="text-[1.1rem]">{day > today ? "Nothing planned yet" : "Nothing recorded"}</EmptyTitle>
              <EmptyDescription>
                Step through days with <Kbd>[</Kbd> <Kbd>]</Kbd>
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-4">
            <CardList col="history-done" title="Done" tasks={rec.done} pool={pool} />
            <CardList col="history-open" title={day < today ? "Left open" : "Planned"} tasks={open} pool={pool} showDay={day < today} />
            <CardList col="history-dropped" title="Dropped" tasks={rec.dropped} pool={pool} dim />
            {rec.notes.length > 0 && (
              <div>
                <h3 className="label rule mb-1.5">Meetings · {rec.notes.length}</h3>
                <div className="flex flex-col gap-1">
                  {[...rec.notes].sort((a, b) => a.time.localeCompare(b.time)).map((n) => (
                    <Link
                      key={n.id}
                      href={`/notes/${n.id}`}
                      className="flex items-center gap-3 rounded-md border border-transparent px-2 py-1.5 transition-colors hover:border-border hover:bg-card"
                    >
                      <span className="w-11 shrink-0 text-muted-foreground">{n.time}</span>
                      <span className="min-w-0 flex-1 truncate">{n.title || "Untitled"}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
      <aside className="flex flex-col gap-3">
        <Link href={historyHref(month)} className="label px-1 hover:text-primary">
          {periodLabel(month)} · {summary.done} done
        </Link>
        <Heatmap period={month} summary={summary} today={today} selected={day} compact onPick={(d) => onPick(periodFor("day", d))} />
      </aside>
    </div>
  )
}

function CardList({ col, title, tasks, pool, dim, showDay }: { col: string; title: string; tasks: ReadonlyArray<Task>; pool: ReadonlyArray<Task>; dim?: boolean; showDay?: boolean }) {
  if (tasks.length === 0) return null
  return (
    <div data-col={col}>
      <h3 className="label rule mb-1.5">
        {title} · {tasks.length}
      </h3>
      <div className="flex flex-col gap-1">
        {tasks.map((t) => (
          <TaskCard key={t.id} task={t} all={pool} dim={dim} showDay={showDay} />
        ))}
      </div>
    </div>
  )
}

function Stats({ summary, pastDays }: { summary: Summary; pastDays: number }) {
  const items: ReadonlyArray<readonly [string, string | number, string?]> = [
    ["Done", summary.done],
    ["Per active day", summary.activeDays ? (summary.done / summary.activeDays).toFixed(1) : "—"],
    ["Active days", `${summary.activeDays}/${pastDays}`],
    ["Meetings", summary.notes],
    ["Dropped", summary.dropped],
    ["Left open", summary.leftOpen],
    ["Best day", summary.bestDay ? `${summary.bestDay.done}` : "—", summary.bestDay ? shortDay(summary.bestDay.day) : undefined]
  ]
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4 lg:grid-cols-7" aria-label="summary">
      {items.map(([label, value, sub]) => (
        <div key={label} className="flex flex-col gap-0.5 bg-background px-3 py-2">
          <dt className="label">{label}</dt>
          <dd className="text-[1.3rem] leading-tight font-bold tabular-nums">
            {value}
            {sub && <span className="ml-1.5 text-[0.8rem] font-normal text-muted-foreground">{sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Heatmap({
  period,
  summary,
  today,
  selected,
  compact,
  onPick
}: {
  period: Period
  summary: Summary
  today: string
  selected?: string
  compact?: boolean
  onPick: (day: string) => void
}) {
  const weeks = calendarWeeks(period)
  const max = Math.max(0, ...[...summary.days.values()].map((r) => r.done.length))
  const dense = compact || weeks.length > 9
  return (
    <div role="grid" aria-label="calendar" className="flex flex-col gap-1">
      <div role="row" className="grid grid-cols-7 gap-1">
        {MONDAY_FIRST.map((d) => (
          <span key={d} role="columnheader" className="px-1 text-[0.75rem] text-muted-foreground">
            {WEEKDAYS[d]}
          </span>
        ))}
      </div>
      {weeks.map((week, i) => (
        <div key={i} role="row" className="grid grid-cols-7 gap-1">
          {week.map((d, j) => {
            if (!d) return <span key={j} role="gridcell" />
            const rec = summary.days.get(d)
            const done = rec?.done.length ?? 0
            const notes = rec?.notes.length ?? 0
            const first = d.endsWith("-01") || d === period.from
            return (
              <button
                key={d}
                type="button"
                role="gridcell"
                aria-label={`${shortDay(d)}: ${done} done${notes ? `, ${notes} meeting${notes > 1 ? "s" : ""}` : ""}`}
                aria-selected={d === selected}
                onClick={() => onPick(d)}
                className={cn(
                  "group/cell relative flex flex-col items-start justify-between rounded-sm px-1.5 py-1 text-left transition-[outline-color,transform] outline-2 outline-offset-1 outline-transparent hover:outline-ring/60 focus-visible:outline-ring",
                  dense ? "h-9" : "h-16",
                  HEAT[heat(done, max)],
                  d > today && "opacity-45",
                  d === today && "ring-1 ring-primary",
                  d === selected && "outline-primary"
                )}
              >
                <span className="text-[0.75rem] leading-none tabular-nums opacity-80">
                  {first ? shortDay(d).slice(4) : d.slice(8)}
                </span>
                {!dense && done > 0 && <span className="text-[1.05rem] leading-none font-bold tabular-nums">{done}</span>}
                {notes > 0 && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-st-doing" aria-hidden />}
              </button>
            )
          })}
        </div>
      ))}
      <div className="mt-1 flex items-center gap-1.5 px-1 text-[0.75rem] text-muted-foreground">
        Less
        {HEAT.map((c) => (
          <span key={c} className={cn("size-3 rounded-[2px]", c)} />
        ))}
        More
        <span className="ml-3 size-1.5 rounded-full bg-st-doing" /> Meeting
      </div>
    </div>
  )
}

function Breakdown({ title, label, rows, total, empty }: { title: string; label: string; rows: ReadonlyArray<readonly [string, number]>; total: number; empty: string }) {
  const top = rows.slice(0, 8)
  const max = top[0]?.[1] ?? 1
  return (
    <section aria-label={label}>
      <h2 className="label rule mb-1.5">{title}</h2>
      {top.length === 0 ? (
        <Hint>{empty}</Hint>
      ) : (
        <ul className="flex flex-col gap-1">
          {top.map(([name, n]) => (
            <li key={name} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 px-1 text-[0.9rem]">
              <span className={cn("truncate", name.startsWith("#") ? "text-primary/80" : "text-foreground/85")}>{name}</span>
              <span className="h-1.5 rounded-full bg-muted">
                <span className="block h-full rounded-full bg-st-done/70" style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <span className="text-right text-[0.8rem] whitespace-nowrap text-muted-foreground tabular-nums">
                {n} · {Math.round((n / Math.max(total, 1)) * 100)}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="px-2 py-1 text-[0.85rem] text-muted-foreground/70">{children}</p>
}

function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-16 w-full" />
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: 35 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    </div>
  )
}
