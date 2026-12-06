import { Archive as ArchiveIcon, CalendarDays, Plus, Share2, Users } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useParams, useSearch } from "wouter"
import { fromDayKey, type Note, type NoteKind, parseNote, relativeDay, shortDay, type Task, toDayKey } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Hint } from "@/components/app/Keys"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { NoteText, Tokens } from "@/components/app/NoteText"
import { AreaDot, AreaToggle, AREA_CHOICES } from "@/components/app/Area"
import { KindToggle, RetroBadge, RetroPrep } from "@/components/app/RetroPrep"
import { ShareDialog } from "@/components/app/ShareDialog"
import { StatusGlyph } from "@/components/app/status"
import { useIsMobile } from "@/hooks/use-mobile"
import { useNewNote } from "@/hooks/useNewNote"
import { useNoteActions, useNotes, useNoteTasks, useTasks } from "@/lib/queries"
import { useShownArea, useUi } from "@/lib/store"
import { useToday } from "@/lib/today"
import { cn } from "@/lib/utils"
import { CodeText } from "@/components/app/CodeText"
import { VimEditor, type VimEditorHandle } from "@/components/app/VimEditor"

export function NotesView() {
  const { id } = useParams<{ id?: string }>()
  const [, navigate] = useLocation()
  const { data: notes = [], isPending } = useNotes()
  const filter = useUi((s) => s.filter)
  const newNote = useNewNote()
  const today = useToday()
  const showArea = useShownArea() === "all"

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return q ? notes.filter((n) => `${n.title} ${n.text} ${n.tags.join(" ")} ${n.people.join(" ")}`.toLowerCase().includes(q)) : notes
  }, [notes, filter])
  const own = visible.filter((n) => n.canEdit)
  const shared = visible.filter((n) => !n.canEdit)
  const note = notes.find((n) => n.id === id)

  useEffect(() => {
    if (!id && !isPending && notes[0] && window.innerWidth >= 768) navigate(`/notes/${notes[0].id}`, { replace: true })
  }, [id, isPending, notes, navigate])

  const item = (n: Note) => {
    const p = parseNote(n.text, n.date)
    return (
      <Link
        key={n.id}
        href={`/notes/${n.id}`}
        className={cn(
          "flex flex-col rounded-md border border-transparent px-2.5 py-2 transition-colors hover:bg-card",
          n.id === id && "border-border bg-card"
        )}
      >
        <span className="flex items-center gap-1.5 truncate font-bold">
          {showArea && <AreaDot area={n.area} />}
          <span className="truncate">{n.title || "Untitled"}</span>
          <RetroBadge note={n} />
        </span>
        <span className="truncate text-[0.8rem] text-muted-foreground">
          {relativeDay(n.date, today)} · {n.time}
          {p.actions.length > 0 && ` · ${p.actions.length} action${p.actions.length > 1 ? "s" : ""}`}
          {n.canEdit ? "" : ` · ${n.ownerName}`}
        </span>
      </Link>
    )
  }

  return (
    <div className="grid h-[calc(100svh-3rem)] grid-cols-1 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className={cn("border-r border-border md:block", id ? "hidden" : "block")}>
        <ScrollArea className="h-full">
          <div className="flex flex-col gap-0.5 p-3">
            <Button variant="outline" size="sm" className="mb-2 justify-between" onClick={newNote}>
              <span className="flex items-center gap-1.5">
                <Plus /> Meeting note
              </span>
              <Hint>n</Hint>
            </Button>
            {own.map(item)}
            {shared.length > 0 && (
              <>
                <h3 className="label rule mt-4 mb-1 px-1">
                  <Users className="size-3.5" /> Shared with you
                </h3>
                {shared.map(item)}
              </>
            )}
            {!isPending && visible.length === 0 && <p className="px-2 py-3 text-[0.85rem] text-muted-foreground">{filter ? "No note matches" : "No notes yet"}</p>}
          </div>
        </ScrollArea>
      </aside>
      <main className={cn("min-w-0", !id && "hidden md:block")}>
        {note ? (
          <NoteEditor key={note.id} note={note} />
        ) : (
          !isPending && (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyTitle>{id ? "This note is gone" : "No note open"}</EmptyTitle>
                <EmptyDescription>
                  Write one during a meeting. Lines starting with <code className="text-primary">!</code> are decisions, lines starting with{" "}
                  <code className="text-st-doing">&gt;</code> become tasks.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={newNote}>
                  <Plus /> Meeting note
                </Button>
              </EmptyContent>
            </Empty>
          )
        )}
      </main>
    </div>
  )
}

function NoteEditor({ note }: { note: Note }) {
  const actions = useNoteActions()
  const [, navigate] = useLocation()
  const search = useSearch()
  const today = useToday()
  const mobile = useIsMobile()
  const [title, setTitle] = useState(note.title)
  const [text, setText] = useState(note.text)
  const [time, setTime] = useState(note.time)
  const [dateOpen, setDateOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const pending = useRef<{ title?: string; text?: string; time?: string }>({})
  const timer = useRef<number | undefined>(undefined)
  const titleRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<VimEditorHandle>(null)

  const flush = () => {
    window.clearTimeout(timer.current)
    const patch = pending.current
    pending.current = {}
    if (Object.keys(patch).length === 0) return
    setSaving(true)
    actions.update.mutate({ id: note.id, patch }, { onSettled: () => setSaving(false) })
  }
  const queue = (p: { title?: string; text?: string; time?: string }) => {
    pending.current = { ...pending.current, ...p }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 650)
  }
  useEffect(() => () => flush(), [])
  useEffect(() => {
    if (search.includes("focus=title")) titleRef.current?.focus()
  }, [search])

  const own = useTasks()
  const shared = useNoteTasks(note.id, !note.canEdit)
  const linked: ReadonlyArray<Task> = note.canEdit ? (own.data ?? []).filter((t) => t.sourceNoteId === note.id) : (shared.data ?? [])
  const parsed = parseNote(text, note.date)
  const retro = note.kind === "retro"
  const shown = useUi((s) => s.area)
  const setArea = useUi((s) => s.setArea)
  const setKind = (kind: NoteKind) =>
    actions.update.mutate(
      { id: note.id, patch: { kind } },
      // A retro moves to work: keep it in sight when the app shows only personal.
      { onSuccess: () => kind === "retro" && shown === "personal" && setArea("work") }
    )
  // Points go in as the note's last line, saved with the rest of the text.
  const append = (line: string) => {
    const next = text === "" || text.endsWith("\n") ? `${text}${line}` : `${text}\n${line}`
    setText(next)
    queue({ text: next })
  }

  const header = (
    <div className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:px-6">
      <div className="flex items-center gap-2">
        <Input
          ref={titleRef}
          value={title}
          readOnly={!note.canEdit}
          onChange={(e) => {
            setTitle(e.target.value)
            queue({ title: e.target.value })
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              textRef.current?.focus()
            }
          }}
          placeholder={retro ? "Retro title" : "Meeting title"}
          className="h-auto border-none bg-transparent px-0 !text-[1.6rem] leading-tight font-bold shadow-none focus-visible:ring-0 dark:bg-transparent"
          aria-label="title"
        />
        <span className="flex w-16 shrink-0 items-center justify-end gap-1.5 text-[0.8rem] text-muted-foreground" aria-live="polite">
          {saving ? <Spinner className="size-3.5" /> : note.canEdit ? "Saved" : "Read-only"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[0.9rem]">
        {note.canEdit ? (
          <>
            <Popover open={dateOpen} onOpenChange={setDateOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="xs" className="font-normal">
                  <CalendarDays /> {relativeDay(note.date, today)} · {shortDay(note.date)}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  weekStartsOn={1}
                  selected={fromDayKey(note.date)}
                  onSelect={(d) => {
                    if (d) actions.update.mutate({ id: note.id, patch: { date: toDayKey(d) } })
                    setDateOpen(false)
                  }}
                />
              </PopoverContent>
            </Popover>
            <Input
              type="time"
              value={time}
              onChange={(e) => {
                setTime(e.target.value)
                queue({ time: e.target.value })
              }}
              className="h-6 w-24 border-none bg-transparent px-1 shadow-none dark:bg-transparent"
              aria-label="time"
            />
            <KindToggle value={note.kind} onChange={setKind} />
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <AreaToggle
                    label="area"
                    size="sm"
                    value={note.area}
                    options={AREA_CHOICES}
                    locked={retro && "a retro is always work"}
                    onChange={(area) => actions.update.mutate({ id: note.id, patch: { area } })}
                  />
                </span>
              </TooltipTrigger>
              {retro && <TooltipContent>A retro is always work</TooltipContent>}
            </Tooltip>
          </>
        ) : (
          <span className="text-muted-foreground">
            {shortDay(note.date)} · {note.time} · by {note.ownerName}
          </span>
        )}
        {note.tags.map((t) => (
          <span key={t} className="text-primary">{t}</span>
        ))}
        {note.people.map((p) => (
          <span key={p} className="text-foreground/75">{p}</span>
        ))}
        {note.canEdit && (
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="xs" onClick={() => setShareOpen(true)}>
              <Share2 /> Share{note.shares.length > 0 || note.publicToken ? ` · ${note.shares.length + (note.publicToken ? 1 : 0)}` : ""}
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="archive note"
                  className="text-muted-foreground"
                  onClick={() => {
                    flush()
                    actions.archive.mutate(note.id, { onSuccess: () => navigate("/notes") })
                  }}
                >
                  <ArchiveIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Archive, with its untouched actions</TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>
    </div>
  )

  const editor = note.canEdit ? (
    <div className="flex h-full flex-col">
      <VimEditor
        ref={textRef}
        label="notes"
        value={text}
        onChange={(v) => {
          setText(v)
          queue({ text: v })
        }}
        onBlur={flush}
        placeholder={"Attendees, context…\n\n! a decision\n> an action @who ^fri"}
        className="min-h-0 flex-1 text-[1.02rem] leading-relaxed [&_.cm-editor]:h-full [&_.cm-scroller]:px-4 [&_.cm-scroller]:py-4 sm:[&_.cm-scroller]:px-6 [&_.cm-vim-panel]:px-4 sm:[&_.cm-vim-panel]:px-6"
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-[0.8rem] text-muted-foreground sm:px-6">
        <span>
          <code className="text-primary">! </code>Decision
        </span>
        <span>
          <code className="text-st-doing">&gt; </code>Action → task
        </span>
        <span>
          In actions: <span className="text-primary">#tag</span> <span className="text-foreground/75">@who</span> <span className="text-st-waiting">^fri</span> !waiting
        </span>
      </div>
    </div>
  ) : (
    <ScrollArea className="h-full">
      <NoteText text={note.text} className="px-4 py-4 sm:px-6" />
    </ScrollArea>
  )

  const preview = (
    <ScrollArea className="h-full bg-card/30">
      <div className="flex flex-col gap-5 p-4">
        {note.canEdit && retro && <RetroPrep note={note} text={text} onAppend={append} />}
        <section>
          <h3 className="label rule mb-2">Decisions · {parsed.decisions.length}</h3>
          {parsed.decisions.length > 0 ? (
            <ul className="flex flex-col gap-1.5">
              {parsed.decisions.map((d, i) => (
                <li key={i} className="animate-rise border-l-2 border-primary py-0.5 pl-2.5">
                  <Tokens text={d} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[0.85rem] text-muted-foreground">Start a line with <code className="text-primary">! </code></p>
          )}
        </section>
        <section>
          <h3 className="label rule mb-2">Actions → tasks · {linked.length}</h3>
          {linked.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {linked.map((t) => (
                <LinkedTask key={t.id} task={t} readOnly={!note.canEdit} />
              ))}
            </ul>
          ) : (
            <p className="text-[0.85rem] text-muted-foreground">Start a line with <code className="text-st-doing">&gt; </code> and it lands on your board</p>
          )}
        </section>
      </div>
    </ScrollArea>
  )

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="min-h-0 flex-1">
        {mobile ? (
          <div className="flex h-full flex-col">
            <div className="min-h-[50%] flex-1">{editor}</div>
            <div className="max-h-[45%] border-t border-border">{preview}</div>
          </div>
        ) : (
          // The prep needs room: a retro opens with a wider side column.
          <ResizablePanelGroup key={note.kind} orientation="horizontal">
            <ResizablePanel defaultSize={retro ? "56" : "64"} minSize="35">
              {editor}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={retro ? "44" : "36"} minSize="22">
              {preview}
            </ResizablePanel>
          </ResizablePanelGroup>
        )}
      </div>
      {note.canEdit && (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          title={note.title || "Untitled"}
          kind="note"
          shares={note.shares}
          publicUrl={note.publicToken ? `${window.location.origin}/s/n/${note.publicToken}` : null}
          onShare={(email) => actions.share.mutateAsync({ id: note.id, email })}
          onUnshare={(email) => actions.unshare.mutate({ id: note.id, email })}
          onPublic={(enabled) => actions.publicLink.mutate({ id: note.id, enabled })}
        />
      )}
    </div>
  )
}

function LinkedTask({ task, readOnly }: { task: Task; readOnly: boolean }) {
  const open = useUi((s) => s.open)
  const today = useToday()
  const content = (
    <>
      <StatusGlyph status={task.status} className="animate-none" />
      <span className="min-w-0 flex-1">
        <span className={cn("strike", (task.status === "done" || task.status === "dropped") && "text-muted-foreground")} data-on={task.status === "done" || task.status === "dropped"}>
          <CodeText text={task.title} />
        </span>
        <span className="block text-[0.8rem] text-muted-foreground">
          {relativeDay(task.day, today)}
          {task.people.length > 0 && ` · ${task.people.join(" ")}`}
        </span>
      </span>
    </>
  )
  return (
    <li className="animate-rise">
      {readOnly ? (
        <div className="flex items-start gap-1.5 rounded-md px-1.5 py-1">{content}</div>
      ) : (
        <button type="button" onClick={() => open(task.id)} className="flex w-full items-start gap-1.5 rounded-md border border-transparent px-1.5 py-1 text-left transition-colors hover:border-border hover:bg-card">
          {content}
        </button>
      )}
    </li>
  )
}
