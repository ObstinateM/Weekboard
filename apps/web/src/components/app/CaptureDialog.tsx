import { useEffect, useRef, useState } from "react"
import { parseLine, relativeDay } from "@weekboard/domain"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { useTaskActions } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { reveal } from "@/lib/spatial"
import { STATUS_META } from "./status"
import { cn } from "@/lib/utils"

export function CaptureDialog() {
  const overlay = useUi((s) => s.overlay)
  const seed = useUi((s) => s.captureSeed)
  const setOverlay = useUi((s) => s.setOverlay)
  const select = useUi((s) => s.select)
  const setFlash = useUi((s) => s.setFlash)
  const actions = useTaskActions()
  const [value, setValue] = useState("")
  const [count, setCount] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const open = overlay === "capture"

  useEffect(() => {
    if (open) {
      setValue(seed)
      setCount(0)
    }
  }, [open, seed])

  const parsed = parseLine(value, actions.today)

  const submit = async (keepOpen: boolean) => {
    if (!parsed.title) return
    const task = await actions.create({
      title: parsed.title,
      status: parsed.status,
      day: parsed.day === undefined ? null : parsed.day,
      tags: parsed.tags,
      people: parsed.people
    })
    select(task.id)
    setFlash(task.id)
    reveal(task.id)
    setCount((c) => c + 1)
    if (keepOpen) {
      setValue(seed)
      input.current?.focus()
    } else setOverlay(null)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setOverlay(null)}>
      <DialogContent showCloseButton={false} className="top-[22%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">new task</DialogTitle>
        <DialogDescription className="sr-only">type a task, tokens set its fields</DialogDescription>
        <label className="flex items-center gap-2 px-4 py-3.5">
          <span className="font-bold text-primary">$</span>
          <input
            ref={input}
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                void submit(e.shiftKey)
              }
            }}
            placeholder="write the release notes #launch @sam ^fri"
            aria-label="new task"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent text-[1.15rem] caret-primary outline-none placeholder:text-muted-foreground/60"
          />
        </label>
        <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-2 text-[0.9rem]">
          {parsed.title ? (
            <>
              <span className="font-bold">{parsed.title}</span>
              {parsed.tags.map((t) => (
                <span key={t} className="text-primary">{t}</span>
              ))}
              {parsed.people.map((p) => (
                <span key={p} className="text-foreground/75">{p}</span>
              ))}
              <span className="text-muted-foreground">→ {parsed.day === undefined || parsed.day === null ? "inbox" : relativeDay(parsed.day, actions.today)}</span>
              {parsed.status && <span className={cn("font-bold", STATUS_META[parsed.status].text)}>{parsed.status}</span>}
            </>
          ) : (
            <span className="text-muted-foreground">
              <span className="text-primary">#</span>project <span className="text-foreground/75">@</span>person <span>^</span>fri ^tom ^30/09 <span>!</span>blocked
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 bg-muted/60 px-4 py-2 text-[0.8rem] text-muted-foreground">
          <span>{count > 0 ? `${count} added` : "everything after the title is optional"}</span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd> add <Kbd>⇧↵</Kbd> add another <Kbd>esc</Kbd>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
