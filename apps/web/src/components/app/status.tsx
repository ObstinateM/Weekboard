import type { TaskStatus } from "@weekboard/domain"
import { cn } from "@/lib/utils"

export const STATUS_META: Record<TaskStatus, { glyph: string; text: string; bg: string; border: string }> = {
  todo: { glyph: " ", text: "text-st-todo", bg: "bg-st-todo", border: "border-st-todo" },
  doing: { glyph: "~", text: "text-st-doing", bg: "bg-st-doing", border: "border-st-doing" },
  blocked: { glyph: "!", text: "text-st-blocked", bg: "bg-st-blocked", border: "border-st-blocked" },
  waiting: { glyph: "?", text: "text-st-waiting", bg: "bg-st-waiting", border: "border-st-waiting" },
  done: { glyph: "x", text: "text-st-done", bg: "bg-st-done", border: "border-st-done" },
  dropped: { glyph: "-", text: "text-st-dropped", bg: "bg-st-dropped", border: "border-st-dropped" }
}

/** Plain words for each status, as people read them. */
export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "To do",
  doing: "In progress",
  blocked: "Blocked",
  waiting: "Waiting",
  done: "Done",
  dropped: "Dropped"
}

export function StatusGlyph({ status, className }: { status: TaskStatus; className?: string }) {
  const meta = STATUS_META[status]
  return (
    <span
      key={status}
      aria-label={STATUS_LABEL[status]}
      className={cn(
        "inline-flex h-[1.35em] w-[2.4ch] shrink-0 animate-pop items-center justify-center font-bold leading-none select-none",
        meta.text,
        className
      )}
    >
      <span className="opacity-60">[</span>
      <span className="w-[0.9ch] text-center">{meta.glyph}</span>
      <span className="opacity-60">]</span>
    </span>
  )
}

export function StatusPill({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status]
  return <span className={cn("text-[0.8rem] leading-5 font-bold", meta.text)}>{STATUS_LABEL[status]}</span>
}
