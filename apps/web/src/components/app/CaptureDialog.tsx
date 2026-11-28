import { useEffect, useLayoutEffect, useRef, useState } from "react"
import {
  addDays,
  type Area,
  AREAS,
  parseArea,
  type DayKey,
  parseDay,
  parseLine,
  relativeDay,
  TASK_STATUSES,
  type TaskStatus,
  type TokenAt,
  tokenAt,
  WEEKDAYS,
  weekday
} from "@weekboard/domain"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { CalendarDays, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useKnownTokens, useMe, useTaskActions } from "@/lib/queries"
import { AreaToggle, AREA_CHOICES } from "./Area"
import { shownArea, useUi } from "@/lib/store"
import { reveal } from "@/lib/spatial"
import { CodeText } from "./CodeText"
import { STATUS_LABEL, STATUS_META } from "./status"
import { cn } from "@/lib/utils"

interface Suggestion {
  readonly value: string
  readonly hint?: string
  readonly className?: string
}

const SUGGESTION_LIMIT = 6
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const DAY_CHOICES: ReadonlyArray<readonly [string, number | null]> = [
  ["Inbox", null],
  ["Today", 0],
  ["Tomorrow", 1]
]

const TOKEN_CLASS: Record<TokenAt["sigil"], string> = {
  "#": "text-primary",
  "@": "text-foreground/75",
  "^": "text-st-waiting",
  "!": "",
  "~": "text-foreground/75"
}

const daySuggestions = (query: string, today: DayKey): Array<Suggestion> => {
  const words = ["today", "tom", ...Array.from({ length: 7 }, (_, i) => WEEKDAYS[weekday(addDays(today, i + 2))]!), "inbox"]
  return words.filter((w) => w.startsWith(query)).map((w) => ({ value: w, hint: relativeDay(parseDay(w, today) ?? null, today) }))
}

function useSuggestions(token: TokenAt | undefined, today: DayKey): Array<Suggestion> {
  const { tags, people } = useKnownTokens()

  if (!token) return []
  const q = token.query.toLowerCase()
  let list: Array<Suggestion>
  switch (token.sigil) {
    case "#":
    case "@":
      list = (token.sigil === "#" ? tags : people).filter((v) => v.startsWith(token.sigil + q)).map((v) => ({ value: v.slice(1) }))
      break
    case "^":
      list = daySuggestions(q, today)
      break
    case "!":
      list = TASK_STATUSES.filter((s) => s.startsWith(q)).map((s: TaskStatus) => ({ value: s, className: STATUS_META[s].text }))
      break
    case "~":
      list = AREAS.filter((a) => a.startsWith(q)).map((a) => ({ value: a }))
      break
  }
  // Nothing left to complete once the token is typed out in full.
  if (list.length === 1 && list[0]!.value === q) return []
  return list.slice(0, SUGGESTION_LIMIT)
}

export function CaptureDialog() {
  const overlay = useUi((s) => s.overlay)
  const seed = useUi((s) => s.captureSeed)
  const setOverlay = useUi((s) => s.setOverlay)
  const select = useUi((s) => s.select)
  const setFlash = useUi((s) => s.setFlash)
  const shown = useUi(shownArea)
  const actions = useTaskActions()
  const [value, setValue] = useState("")
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [count, setCount] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const pendingCaret = useRef<number | null>(null)
  const open = overlay === "capture"
  const { data: me } = useMe()
  // The buttons under the line; a token typed in the line wins over them.
  const [pickArea, setPickArea] = useState<Area | undefined>(undefined)
  const [pickDay, setPickDay] = useState<DayKey | null | undefined>(undefined)
  const [notes, setNotes] = useState("")
  const [withNotes, setWithNotes] = useState(false)

  useEffect(() => {
    if (open) {
      setValue(seed)
      setCaret(seed.length)
      setCount(0)
      setPickArea(undefined)
      setPickDay(undefined)
      setNotes("")
      setWithNotes(false)
    }
  }, [open, seed])

  useLayoutEffect(() => {
    if (pendingCaret.current === null) return
    input.current?.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value])

  const parsed = parseLine(value, actions.today)
  const area: Area = parsed.area ?? pickArea ?? (shown === "all" ? (me?.defaultArea ?? "work") : shown)
  const day: DayKey | null = parsed.day !== undefined ? parsed.day : pickDay !== undefined ? pickDay : null
  // Picking a button drops the matching token from the line, so the two never disagree.
  const dropTokens = (sigil: "^" | "~") => {
    const next = value
      .split(/(\s+)/)
      .filter((w) => !(w.startsWith(sigil) && w.length > 1 && (sigil === "^" ? parseDay(w.slice(1), actions.today) !== undefined : parseArea(w.slice(1)) !== undefined)))
      .join("")
      .replace(/\s{2,}/g, " ")
    if (next !== value) edit(next, Math.min(caret, next.length))
  }
  const chooseArea = (a: Area) => {
    dropTokens("~")
    setPickArea(a)
  }
  const chooseDay = (d: DayKey | null) => {
    dropTokens("^")
    setPickDay(d)
  }
  const token = tokenAt(value, caret)
  const suggestions = useSuggestions(dismissed ? undefined : token, actions.today)
  const showSuggestions = suggestions.length > 0
  const highlighted = Math.min(active, suggestions.length - 1)
  const tokenKey = token ? `${token.sigil}${token.start}` : ""

  useEffect(() => setActive(0), [tokenKey])

  const edit = (next: string, at: number) => {
    setValue(next)
    setCaret(at)
    setDismissed(false)
  }

  const accept = (s: Suggestion) => {
    if (!token) return
    const after = value.slice(token.end)
    const insert = `${token.sigil}${s.value}${/^\s/.test(after) ? "" : " "}`
    const at = token.start + insert.length + (/^\s/.test(after) ? 1 : 0)
    pendingCaret.current = at
    edit(value.slice(0, token.start) + insert + after, at)
  }

  const submit = async (keepOpen: boolean) => {
    if (!parsed.title) return
    const task = await actions.create({
      title: parsed.title,
      status: parsed.status,
      area,
      day,
      tags: parsed.tags,
      people: parsed.people,
      ...(notes.trim() ? { notes } : {})
    })
    select(task.id)
    setFlash(task.id)
    reveal(task.id)
    setCount((c) => c + 1)
    setNotes("")
    if (keepOpen) {
      edit(seed, seed.length)
      input.current?.focus()
    } else setOverlay(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (showSuggestions) {
      const step = e.key === "ArrowDown" || (e.ctrlKey && e.key === "n") ? 1 : e.key === "ArrowUp" || (e.ctrlKey && e.key === "p") ? -1 : 0
      if (step) {
        e.preventDefault()
        setActive((highlighted + step + suggestions.length) % suggestions.length)
        return
      }
      if (e.key === "Tab" || e.key === "Enter") {
        e.preventDefault()
        accept(suggestions[highlighted]!)
        return
      }
    }
    // The dialog's escape handler already closed the list; keep the global one from blurring the input.
    if (e.key === "Escape" && e.defaultPrevented) e.stopPropagation()
    if (e.key === "Enter") {
      e.preventDefault()
      void submit(e.shiftKey)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setOverlay(null)}>
      <DialogContent
        showCloseButton={false}
        className="top-[22%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
        onEscapeKeyDown={(e) => {
          if (!showSuggestions) return
          e.preventDefault()
          setDismissed(true)
        }}
      >
        <DialogTitle className="sr-only">New task</DialogTitle>
        <DialogDescription className="sr-only">Type a task. Tokens like #tag or ^fri set its fields.</DialogDescription>
        <label className="flex items-center gap-2 px-4 py-3.5">
          <span className="font-bold text-primary">$</span>
          <input
            ref={input}
            autoFocus
            value={value}
            onChange={(e) => edit(e.target.value, e.target.selectionStart ?? e.target.value.length)}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={onKeyDown}
            placeholder="Write the release notes #launch @sam ^fri"
            aria-label="new task"
            aria-autocomplete="list"
            aria-controls={showSuggestions ? "capture-suggestions" : undefined}
            aria-activedescendant={showSuggestions ? `capture-suggestion-${highlighted}` : undefined}
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[1.15rem] caret-primary outline-none placeholder:text-muted-foreground/60"
          />
        </label>
        {showSuggestions && token && (
          <ul id="capture-suggestions" role="listbox" aria-label="suggestions" className="flex flex-col border-t border-border p-1">
            {suggestions.map((s, i) => (
              <li
                key={s.value}
                id={`capture-suggestion-${i}`}
                role="option"
                aria-selected={i === highlighted}
                onMouseDown={(e) => {
                  e.preventDefault()
                  accept(s)
                }}
                onMouseMove={() => setActive(i)}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-3 py-1 aria-selected:bg-accent"
              >
                <span className={cn(TOKEN_CLASS[token.sigil], s.className)}>
                  {token.sigil}
                  {s.value}
                </span>
                {s.hint && <span className="ml-auto text-[0.85rem] text-muted-foreground">{s.hint}</span>}
              </li>
            ))}
          </ul>
        )}
        <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2 text-[0.9rem]">
          {parsed.title ? (
            <>
              <span className="font-bold">
                <CodeText text={parsed.title} />
              </span>
              {parsed.tags.map((t) => (
                <span key={t} className="text-primary">{t}</span>
              ))}
              {parsed.people.map((p) => (
                <span key={p} className="text-foreground/75">{p}</span>
              ))}
              <span className="text-muted-foreground">→ {parsed.day === undefined || parsed.day === null ? "Inbox" : capitalise(relativeDay(parsed.day, actions.today))}</span>
              {parsed.status && <span className={cn("font-bold", STATUS_META[parsed.status].text)}>{STATUS_LABEL[parsed.status]}</span>}
              {parsed.area && <span className="text-foreground/75">~{parsed.area}</span>}
            </>
          ) : (
            <span className="text-muted-foreground">
              <span className="text-primary">#</span>project <span className="text-foreground/75">@</span>person <span>^</span>fri ^tom ^30/09 <span>!</span>blocked{" "}
              <code className="code">`code`</code>
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2.5 border-t border-border px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <AreaToggle label="area" size="sm" value={area} options={AREA_CHOICES} onChange={chooseArea} />
            <div role="radiogroup" aria-label="day" className="flex flex-wrap items-center gap-1">
              {DAY_CHOICES.map(([label, offset]) => {
                const d = offset === null ? null : addDays(actions.today, offset)
                const on = day === d
                return (
                  <Button key={label} type="button" role="radio" aria-checked={on} size="xs" variant={on ? "secondary" : "ghost"} className={cn(on && "border border-primary/40 font-bold")} onClick={() => chooseDay(d)}>
                    {label}
                  </Button>
                )
              })}
              <label className="relative">
                <Button type="button" size="xs" variant={day && !DAY_CHOICES.some(([, o]) => o !== null && addDays(actions.today, o) === day) ? "secondary" : "ghost"} asChild>
                  <span>
                    <CalendarDays /> {day && !DAY_CHOICES.some(([, o]) => o !== null && addDays(actions.today, o) === day) ? capitalise(relativeDay(day, actions.today)) : "Pick a day"}
                  </span>
                </Button>
                <input type="date" aria-label="pick a day" value={day ?? ""} onChange={(e) => chooseDay(e.target.value || null)} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
            </div>
            {!withNotes && (
              <Button type="button" size="xs" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setWithNotes(true)}>
                <Plus /> Description
              </Button>
            )}
          </div>
          {withNotes && (
            <textarea
              autoFocus
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  void submit(false)
                }
              }}
              rows={3}
              aria-label="description"
              placeholder="Context, links, - [ ] steps… (⌘↵ to add)"
              className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-[0.95rem] leading-relaxed outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-[3px] focus:ring-ring/50"
            />
          )}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOverlay(null)}>
              Cancel
            </Button>
            <Button type="button" size="sm" disabled={!parsed.title} onClick={() => void submit(false)}>
              Add task
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 bg-muted/60 px-4 py-2 text-[0.8rem] text-muted-foreground">
          <span>{count > 0 ? `${count} added` : "Everything after the title is optional"}</span>
          <span className="flex items-center gap-1.5">
            {showSuggestions ? (
              <>
                <Kbd>↑</Kbd> <Kbd>↓</Kbd> Pick <Kbd>⇥</Kbd> Complete <Kbd>esc</Kbd>
              </>
            ) : (
              <>
                <Kbd>↵</Kbd> Add <Kbd>⇧↵</Kbd> Add another <Kbd>esc</Kbd>
              </>
            )}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
