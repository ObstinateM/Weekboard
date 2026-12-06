import { MessageSquarePlus } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { relativeDay } from "@weekboard/domain"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
import { useAllNotes, useRetroPointActions, useRetroPoints } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { useToday } from "@/lib/today"

/** R from any view: one line for the next retro, private until it is added to the retro note. */
export function RetroPointDialog() {
  const open = useUi((s) => s.overlay === "retro-point")
  const setOverlay = useUi((s) => s.setOverlay)
  const today = useToday()
  const { data: notes = [] } = useAllNotes()
  const { data: points = [] } = useRetroPoints(open)
  const { add } = useRetroPointActions()
  const [text, setText] = useState("")

  const last = notes.filter((n) => n.canEdit && n.kind === "retro" && n.date < today).sort((a, b) => b.date.localeCompare(a.date))[0]
  const pending = points.filter((p) => !last || p.day > last.date).length

  const save = () => {
    if (!text.trim()) return
    add.mutate(text.trim(), {
      onSuccess: () => {
        setText("")
        setOverlay(null)
        toast.success("Noted for the retro")
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && setOverlay(null)}>
      <DialogContent showCloseButton={false} className="top-[18%] translate-y-0 gap-0 p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">Note for the retro</DialogTitle>
        <DialogDescription className="sr-only">One line, kept for your next retro</DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
          className="flex items-center gap-2 px-4 py-3"
        >
          <MessageSquarePlus className="size-4 shrink-0 text-primary" />
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="For the retro: what helped, what got in the way"
            aria-label="retro point"
            className="h-9 min-w-0 flex-1 bg-transparent text-[1.05rem] outline-none placeholder:text-muted-foreground"
          />
        </form>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-[0.8rem] text-muted-foreground">
          <span>
            {pending} point{pending === 1 ? "" : "s"} {last ? `since the last retro, ${relativeDay(last.date, today)}` : "so far"}
          </span>
          <span>Only you see it, until you add it to the retro note</span>
          <span className="ml-auto flex items-center gap-1">
            <Kbd>↵</Kbd> save <Kbd>esc</Kbd> cancel
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
