import { Archive, CalendarDays, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { addDays, fromDayKey, isClosed, relativeDay, shortDay, type Task, TASK_STATUSES, toDayKey } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useTaskActions, useTasks } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"
import { STATUS_META, StatusGlyph } from "./status"
import { CodeText } from "./CodeText"

const words = (value: string, prefix: "#" | "@") =>
  value
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((w) => (w.startsWith(prefix) ? w : `${prefix}${w}`).toLowerCase())

export function TaskSheet() {
  const openId = useUi((s) => s.openTask)
  const open = useUi((s) => s.open)
  const { data: tasks = [] } = useTasks()
  const task = tasks.find((t) => t.id === openId)
  return (
    <Sheet open={!!task} onOpenChange={(o) => !o && open(null)} modal>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 overflow-y-auto border-l-border bg-background p-0 sm:max-w-md"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {task && <TaskDetails key={task.id} task={task} all={tasks} />}
      </SheetContent>
    </Sheet>
  )
}

function TaskDetails({ task, all }: { task: Task; all: ReadonlyArray<Task> }) {
  const actions = useTaskActions()
  const open = useUi((s) => s.open)
  const { today } = actions
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes)
  const [tags, setTags] = useState(task.tags.join(" "))
  const [people, setPeople] = useState(task.people.join(" "))
  const [dayOpen, setDayOpen] = useState(false)
  const [depOpen, setDepOpen] = useState(false)

  useEffect(() => setTitle(task.title), [task.title])
  useEffect(() => setTags(task.tags.join(" ")), [task.tags])
  useEffect(() => setPeople(task.people.join(" ")), [task.people])

  const deps = task.deps.map((id) => all.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const blocks = all.filter((t) => t.deps.includes(task.id))
  const candidates = useMemo(() => all.filter((t) => t.id !== task.id && !task.deps.includes(t.id) && !isClosed(t.status)), [all, task])

  const commitTitle = () => {
    const v = title.trim()
    if (v && v !== task.title) void actions.patch(task.id, { title: v })
    else setTitle(task.title)
  }
  const commitNotes = () => notes !== task.notes && void actions.patch(task.id, { notes })
  const commitTags = () => {
    const v = words(tags, "#")
    if (v.join(" ") !== task.tags.join(" ")) void actions.patch(task.id, { tags: v })
  }
  const commitPeople = () => {
    const v = words(people, "@")
    if (v.join(" ") !== task.people.join(" ")) void actions.patch(task.id, { people: v })
  }

  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur()
  }

  return (
    <>
      <SheetHeader className="gap-1 border-b border-border px-5 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <SheetDescription className="label flex-1">
            ~/task{task.sourceNoteTitle ? ` · from ${task.sourceNoteTitle}` : ""}
          </SheetDescription>
          <Button variant="ghost" size="icon-sm" onClick={() => open(null)} aria-label="close">
            <X />
          </Button>
        </div>
        <SheetTitle asChild>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={blurOnEnter}
            className="h-auto border-none bg-transparent px-0 py-0 !text-[1.35rem] leading-tight font-bold shadow-none focus-visible:ring-0 dark:bg-transparent"
            aria-label="title"
          />
        </SheetTitle>
      </SheetHeader>

      <FieldGroup className="gap-5 px-5 py-4">
        <Field>
          <FieldLabel className="label">status</FieldLabel>
          <ToggleGroup
            type="single"
            value={task.status}
            onValueChange={(v) => v && actions.setStatus(task.id, v as Task["status"])}
            className="flex w-full flex-wrap justify-start gap-1"
            variant="outline"
            size="sm"
          >
            {TASK_STATUSES.map((s) => (
              <ToggleGroupItem
                key={s}
                value={s}
                className={cn(
                  "flex-none gap-1 rounded-sm border px-2 lowercase data-[state=on]:border-current",
                  task.status === s && STATUS_META[s].text
                )}
              >
                <StatusGlyph status={s} className="animate-none" />
                {s}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>

        <Field>
          <FieldLabel className="label">day</FieldLabel>
          <div className="flex flex-wrap items-center gap-1.5">
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 font-normal">
                  <CalendarDays />
                  {task.day ? `${relativeDay(task.day, today)} · ${shortDay(task.day)}` : "inbox"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  weekStartsOn={1}
                  selected={task.day ? fromDayKey(task.day) : undefined}
                  onSelect={(d) => {
                    actions.setDay(task.id, d ? toDayKey(d) : null)
                    setDayOpen(false)
                  }}
                />
              </PopoverContent>
            </Popover>
            <Button variant="ghost" size="sm" onClick={() => actions.setDay(task.id, today)}>
              today
            </Button>
            <Button variant="ghost" size="sm" onClick={() => actions.setDay(task.id, addDays(today, 1))}>
              tomorrow
            </Button>
            <Button variant="ghost" size="sm" onClick={() => actions.setDay(task.id, null)}>
              inbox
            </Button>
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="task-tags" className="label">tags</FieldLabel>
            <Input id="task-tags" value={tags} onChange={(e) => setTags(e.target.value)} onBlur={commitTags} onKeyDown={blurOnEnter} placeholder="#project" />
          </Field>
          <Field>
            <FieldLabel htmlFor="task-people" className="label">people</FieldLabel>
            <Input id="task-people" value={people} onChange={(e) => setPeople(e.target.value)} onBlur={commitPeople} onKeyDown={blurOnEnter} placeholder="@someone" />
          </Field>
        </div>

        <Field>
          <FieldLabel className="label">waits on</FieldLabel>
          <div className="flex flex-col gap-1">
            {deps.map((d) => (
              <div key={d.id} className="group/dep flex items-center gap-1.5 rounded-sm bg-card px-1.5 py-1">
                <StatusGlyph status={d.status} className="animate-none" />
                <button type="button" className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => open(d.id)}>
                  <CodeText text={d.title} />
                </button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="opacity-0 transition-opacity group-hover/dep:opacity-100"
                  aria-label="remove dependency"
                  onClick={() => void actions.patch(task.id, { deps: task.deps.filter((x) => x !== d.id) })}
                >
                  <X />
                </Button>
              </div>
            ))}
            <Popover open={depOpen} onOpenChange={setDepOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="justify-start text-muted-foreground">
                  + add a task it waits on
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-0" align="start">
                <Command>
                  <CommandInput placeholder="search tasks…" />
                  <CommandList>
                    <CommandEmpty>no open task matches</CommandEmpty>
                    <CommandGroup>
                      {candidates.map((c) => (
                        <CommandItem
                          key={c.id}
                          value={`${c.title} ${c.tags.join(" ")} ${c.id}`}
                          onSelect={() => {
                            void actions.patch(task.id, { deps: [...task.deps, c.id] })
                            setDepOpen(false)
                          }}
                        >
                          <StatusGlyph status={c.status} className="animate-none" />
                          <span className="truncate"><CodeText text={c.title} /></span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        </Field>

        {blocks.length > 0 && (
          <Field>
            <FieldLabel className="label">blocks</FieldLabel>
            <div className="flex flex-col gap-1">
              {blocks.map((b) => (
                <button key={b.id} type="button" onClick={() => open(b.id)} className="flex items-center gap-1.5 rounded-sm bg-card px-1.5 py-1 text-left hover:bg-accent">
                  <StatusGlyph status={b.status} className="animate-none" />
                  <span className="truncate"><CodeText text={b.title} /></span>
                </button>
              ))}
            </div>
          </Field>
        )}

        <Field>
          <FieldLabel htmlFor="task-notes" className="label">notes</FieldLabel>
          <Textarea
            id="task-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={commitNotes}
            placeholder="context, links, what you tried…"
            className="min-h-32 resize-y leading-relaxed"
          />
        </Field>

        <Separator />
        <div className="flex flex-col gap-0.5 text-[0.85rem] text-muted-foreground">
          <span>created {shortDay(toDayKey(new Date(task.createdAt)))}</span>
          {task.slip > 0 && <span className="text-st-waiting">carried over {task.slip}× without being done</span>}
          {task.doneOn && <span className="text-st-done">done {shortDay(task.doneOn)}</span>}
        </div>

        <div className="flex items-center justify-between pb-2">
          <span className="text-[0.8rem] text-muted-foreground">
            <Kbd>esc</Kbd> close · <Kbd>j</Kbd>/<Kbd>k</Kbd> next task
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => {
              open(null)
              actions.archive(task.id)
            }}
          >
            <Archive /> archive <Kbd>⌫</Kbd>
          </Button>
        </div>
      </FieldGroup>
    </>
  )
}
