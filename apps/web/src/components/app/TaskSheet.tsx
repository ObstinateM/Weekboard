import { Archive, CalendarDays, Pencil, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { addDays, countSteps, fromDayKey, isClosed, relativeDay, shortDay, type Task, type TaskEvent, TASK_STATUSES, toDayKey, toggleStep } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Hint } from "./Keys"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useKnownTokens, useTaskActions, useTaskEvents, useTaskPool } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AreaToggle, AREA_CHOICES } from "./Area"
import { STATUS_LABEL, STATUS_META, StatusGlyph } from "./status"
import { CodeText } from "./CodeText"
import { TokenField } from "./TokenField"
import { Markdown } from "./Markdown"
import { VimEditor, type VimEditorHandle } from "./VimEditor"

export function TaskSheet() {
  const openId = useUi((s) => s.openTask)
  const open = useUi((s) => s.open)
  const tasks = useTaskPool()
  const task = tasks.find((t) => t.id === openId)
  return (
    <Sheet open={!!task} onOpenChange={(o) => !o && open(null)} modal>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 overflow-y-auto border-l-border bg-background p-0 sm:max-w-lg"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          // Escape closes an open tag or people list first, not the whole sheet.
          if (e.currentTarget instanceof Element && e.currentTarget.querySelector("[data-slot=combobox-content][data-open]")) e.preventDefault()
        }}
      >
        {task && <TaskDetails key={task.id} task={task} all={tasks} />}
      </SheetContent>
    </Sheet>
  )
}

function TaskDetails({ task, all }: { task: Task; all: ReadonlyArray<Task> }) {
  const actions = useTaskActions()
  const open = useUi((s) => s.open)
  const keyHints = useUi((s) => s.keyHints)
  const { today } = actions
  const [title, setTitle] = useState(task.title)
  const [notes, setNotes] = useState(task.notes)
  const known = useKnownTokens()
  const [popupRoot, setPopupRoot] = useState<HTMLDivElement | null>(null)
  const [dayOpen, setDayOpen] = useState(false)
  const [depOpen, setDepOpen] = useState(false)

  useEffect(() => setTitle(task.title), [task.title])

  // Closing the sheet (escape, j/k to another task) unmounts the fields before their blur fires, so save what is still being typed.
  const unsaved = useRef({ task, title, notes, patch: actions.patch })
  unsaved.current = { task, title, notes, patch: actions.patch }
  useEffect(
    () => () => {
      const { task, title, notes, patch } = unsaved.current
      const changes: { title?: string; notes?: string } = {}
      if (title.trim() && title.trim() !== task.title) changes.title = title.trim()
      if (notes !== task.notes) changes.notes = notes
      if (changes.title !== undefined || changes.notes !== undefined) void patch(task.id, changes)
    },
    []
  )

  const deps = task.deps.map((id) => all.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const blocks = all.filter((t) => t.deps.includes(task.id))
  const candidates = useMemo(() => all.filter((t) => t.id !== task.id && !task.deps.includes(t.id) && !isClosed(t.status)), [all, task])

  const commitTitle = () => {
    const v = title.trim()
    if (v && v !== task.title) void actions.patch(task.id, { title: v })
    else setTitle(task.title)
  }
  const commitNotes = () => notes !== task.notes && void actions.patch(task.id, { notes })
  const [editing, setEditing] = useState(!task.notes.trim())
  const editor = useRef<VimEditorHandle>(null)
  const startEditing = () => {
    setEditing(true)
    requestAnimationFrame(() => editor.current?.focus())
  }
  const steps = countSteps(notes)
  const toggle = (line: number) => {
    const next = toggleStep(notes, line)
    setNotes(next)
    void actions.patch(task.id, { notes: next })
  }

  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur()
  }

  return (
    <>
      <SheetHeader className="gap-1 border-b border-border px-5 pt-4 pb-3">
        <div className="flex items-center gap-2">
          <SheetDescription className="label flex-1">
            Task{task.sourceNoteTitle ? ` · from ${task.sourceNoteTitle}` : ""}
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
          <div className="flex items-center gap-2">
            <FieldLabel htmlFor="task-notes" className="label">Description</FieldLabel>
            {steps.total > 0 && (
              <span className="flex items-center gap-2 text-[0.8rem] text-muted-foreground">
                {steps.done} of {steps.total} steps
                <span className="h-1 w-14 overflow-hidden rounded-full bg-border">
                  <span className="block h-full rounded-full bg-st-done transition-[width]" style={{ width: `${(steps.done / steps.total) * 100}%` }} />
                </span>
              </span>
            )}
            {!editing && (
              <Button variant="ghost" size="xs" className="ml-auto text-muted-foreground" onClick={startEditing}>
                <Pencil /> Edit
              </Button>
            )}
          </div>
          {editing ? (
            <>
              <VimEditor
                ref={editor}
                id="task-notes"
                label="description"
                value={notes}
                onChange={setNotes}
                onBlur={() => {
                  commitNotes()
                  if (notes.trim()) setEditing(false)
                }}
                placeholder="Context, links, steps as - [ ] lines…"
                className="flex min-h-40 w-full flex-col rounded-md border border-input px-3 py-2 text-[1rem] leading-relaxed shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30 [&_.cm-editor]:flex-1"
              />
              <p className="text-[0.75rem] text-muted-foreground">
                Formatting: <code className="code">**bold**</code> <code className="code">- list</code> <code className="code">- [ ] step</code> <code className="code">[link](https://…)</code>
              </p>
            </>
          ) : (
            <div
              role="button"
              tabIndex={0}
              aria-label="edit description"
              onClick={startEditing}
              onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && startEditing()}
              className="-mx-2 cursor-text rounded-md px-2 py-1.5 text-[1rem] leading-relaxed transition-colors hover:bg-accent/40"
            >
              <Markdown src={notes} onToggle={toggle} />
            </div>
          )}
        </Field>

        <Field>
          <FieldLabel className="label">Status</FieldLabel>
          <ToggleGroup
            type="single"
            value={task.status}
            onValueChange={(v) => v && actions.setStatus(task.id, v as Task["status"])}
            className="flex w-full flex-wrap justify-start"
            variant="outline"
            size="sm"
            spacing={1}
          >
            {TASK_STATUSES.map((s) => (
              <ToggleGroupItem
                key={s}
                value={s}
                className={cn(
                  "flex-none gap-1 rounded-sm border px-2 data-[state=on]:border-current",
                  task.status === s && STATUS_META[s].text
                )}
              >
                <StatusGlyph status={s} className="animate-none" />
                {STATUS_LABEL[s]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>

        <Field>
          <FieldLabel className="label">Area</FieldLabel>
          <AreaToggle label="area" size="sm" value={task.area} options={AREA_CHOICES} onChange={(v) => actions.setArea(task.id, v)} />
        </Field>

        <Field>
          <FieldLabel className="label">Day</FieldLabel>
          <div className="flex flex-wrap items-center gap-1.5">
            <Popover open={dayOpen} onOpenChange={setDayOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 font-normal">
                  <CalendarDays />
                  {task.day ? `${capitalise(relativeDay(task.day, today))} · ${shortDay(task.day)}` : "Inbox"}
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
              Today
            </Button>
            <Button variant="ghost" size="sm" onClick={() => actions.setDay(task.id, addDays(today, 1))}>
              Tomorrow
            </Button>
            <Button variant="ghost" size="sm" onClick={() => actions.setDay(task.id, null)}>
              Inbox
            </Button>
          </div>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="task-tags" className="label">Tags</FieldLabel>
            <TokenField
              id="task-tags"
              sigil="#"
              value={task.tags}
              known={known.tags}
              onChange={(tags) => void actions.patch(task.id, { tags })}
              placeholder="#project"
              container={popupRoot}
              tokenClassName="text-primary"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="task-people" className="label">People</FieldLabel>
            <TokenField
              id="task-people"
              sigil="@"
              value={task.people}
              known={known.people}
              onChange={(people) => void actions.patch(task.id, { people })}
              placeholder="@someone"
              container={popupRoot}
              tokenClassName="text-foreground/75"
            />
          </Field>
        </div>

        <Field>
          <FieldLabel className="label">Waits on</FieldLabel>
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
                  + Add a task it waits on
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-80 p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search tasks…" />
                  <CommandList>
                    <CommandEmpty>No open task matches</CommandEmpty>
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
            <FieldLabel className="label">Blocks</FieldLabel>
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


        <Separator />
        <Activity task={task} />

        <div className="flex items-center justify-between pb-2">
          <span className="text-[0.8rem] text-muted-foreground">
            {keyHints && (
              <>
                <Hint>esc</Hint> Close · <Hint>j</Hint>/<Hint>k</Hint> Next task
              </>
            )}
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
            <Archive /> Archive <Hint>⌫</Hint>
          </Button>
        </div>
      </FieldGroup>
      {/* Tag and people lists render here so the sheet's modal layer keeps them clickable. */}
      <div ref={setPopupRoot} />
    </>
  )
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const EVENT_TEXT: Record<TaskEvent["kind"], (e: TaskEvent) => string> = {
  done: (e) => (e.toDay ? `Done, finished on ${shortDay(e.toDay)}` : "Done"),
  dropped: () => "Dropped",
  reopened: () => "Reopened",
  slipped: (e) => `Left open on ${shortDay(e.fromDay!)}, moved to ${e.toDay ? shortDay(e.toDay) : "the inbox"}`,
  blocked: () => "Blocked",
  waiting: () => "Waiting on someone",
  freed: () => "No longer blocked or waiting"
}
const EVENT_TONE: Record<TaskEvent["kind"], string> = {
  done: "text-st-done",
  dropped: "text-st-dropped",
  reopened: "",
  slipped: "text-st-waiting",
  blocked: "text-st-blocked",
  waiting: "text-st-waiting",
  freed: ""
}

function Activity({ task }: { task: Task }) {
  const { data: events = [] } = useTaskEvents(task.id)
  return (
    <section aria-label="activity" className="flex flex-col gap-1 text-[0.85rem] text-muted-foreground">
      <h3 className="label">Activity</h3>
      <ol className="flex flex-col gap-0.5">
        <li className="flex gap-3">
          <span className="w-[9ch] shrink-0 tabular-nums">{shortDay(toDayKey(new Date(task.createdAt))).slice(4)}</span>
          <span>Created</span>
        </li>
        {events.map((e, i) => (
          <li key={i} className="flex gap-3">
            <span className="w-[9ch] shrink-0 tabular-nums">{shortDay(e.day).slice(4)}</span>
            <span className={EVENT_TONE[e.kind]}>{EVENT_TEXT[e.kind](e)}</span>
          </li>
        ))}
      </ol>
      {task.slip > 0 && <span className="text-st-waiting">Carried over {task.slip}× without being done</span>}
    </section>
  )
}
