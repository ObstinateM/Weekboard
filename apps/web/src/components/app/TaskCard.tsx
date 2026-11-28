import { ArrowRight, CornerDownLeft, ListChecks, Pause, Play } from "lucide-react"
import { type DragEvent, type ReactNode, useLayoutEffect, useRef, useState } from "react"
import { countSteps, isClosed, plainText, relativeDay, type Task } from "@weekboard/domain"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu"
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Hint } from "./Keys"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useTaskActions } from "@/lib/queries"
import { useShownArea, useUi } from "@/lib/store"
import { AreaDot } from "./Area"
import { cn } from "@/lib/utils"
import { STATUS_LABEL, STATUS_META, StatusGlyph } from "./status"
import { CodeText } from "./CodeText"
import { Markdown } from "./Markdown"
import { TaskMenuButton, TaskMenuItems, TaskStatusItems } from "./TaskMenu"

interface Props {
  task: Task
  all: ReadonlyArray<Task>
  showDay?: boolean
  showSource?: boolean
  readOnly?: boolean
  dim?: boolean
  /** Lines of description shown under the title; 0 hides it. */
  excerpt?: 0 | 2 | 3
  /** "row": a list line with a one-line preview and start/pause, for today's list. */
  variant?: "card" | "row"
  /** Title only, for side lists. */
  dense?: boolean
}

export function TaskCard({ task, all, showDay, showSource = true, readOnly, dim, excerpt = 2, variant = "card", dense = false }: Props) {
  const row = variant === "row"
  const selected = useUi((s) => s.selected === task.id)
  const flash = useUi((s) => s.flash === task.id)
  const select = useUi((s) => s.select)
  const open = useUi((s) => s.open)
  const actions = useTaskActions()
  const { today } = actions
  const showArea = useShownArea() === "all"

  const deps = task.deps.map((id) => all.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const openDeps = deps.filter((d) => !isClosed(d.status))
  const blocks = all.filter((t) => t.deps.includes(task.id) && !isClosed(t.status))
  const closed = isClosed(task.status)
  const slipped = !closed && task.slip > 0 && (!task.day || task.day <= today)

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData("text/task", task.id)
    e.dataTransfer.effectAllowed = "move"
    select(task.id)
  }

  const body = (
    <div
      data-task-card={task.id}
      data-selected={selected}
      draggable={!readOnly}
      onDragStart={onDragStart}
      onClick={() => select(task.id)}
      onDoubleClick={() => !readOnly && open(task.id)}
      className={cn(
        "group/card relative flex animate-rise items-start gap-1.5 rounded-md border border-transparent transition-[border-color,background-color,opacity,box-shadow] duration-150",
        row ? (dense ? "py-1 pr-1.5 pl-1" : "py-2 pr-2 pl-1.5") : "bg-card/70 py-1.5 pr-2 pl-1",
        "hover:border-border hover:bg-card",
        "data-[selected=true]:border-primary/60 data-[selected=true]:bg-card data-[selected=true]:shadow-[0_0_0_3px_var(--glow)]",
        flash && "animate-flash",
        dim && "opacity-45",
        !readOnly && "cursor-pointer active:cursor-grabbing"
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute top-1.5 -left-3.5 font-bold text-primary opacity-0 transition-all duration-150 group-data-[selected=true]/card:-left-3 group-data-[selected=true]/card:opacity-100"
      >
        ›
      </span>

      {readOnly ? (
        <StatusGlyph status={task.status} className="mt-px" />
      ) : (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                select(task.id)
              }}
              className="mt-px rounded-sm transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`status: ${STATUS_LABEL[task.status]}`}
            >
              <StatusGlyph status={task.status} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={(e) => e.preventDefault()}>
            <DropdownMenuLabel className="label">status</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <TaskStatusItems task={task} kit="dropdown" />
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <div className="min-w-0 flex-1">
        <div className={cn("leading-snug break-words", row && !dense && "font-bold", dense && "text-[0.95rem]")}>
          {showArea && <AreaDot area={task.area} className="mr-1.5 mb-0.5 align-middle" />}
          <span className={cn("strike", closed && "font-normal text-muted-foreground")} data-on={closed}>
            <CodeText text={task.title} />
          </span>
        </div>
        {row
          ? !dense && task.notes.trim() && !closed && <p className="truncate text-[0.88rem] text-muted-foreground">{plainText(task.notes)}</p>
          : excerpt !== 0 && task.notes.trim() && !closed && (
            <Excerpt lines={excerpt}>
              <Markdown src={task.notes} compact />
            </Excerpt>
          )}
        <Meta task={task} showDay={showDay} showSource={showSource && !dense} slipped={slipped} openDeps={openDeps} depsCount={deps.length} blocks={blocks.length} today={today} row={row} />
      </div>

      {!readOnly && (
        <div
          className={cn(
            "flex shrink-0 items-center gap-0.5 transition-opacity duration-150 group-hover/card:opacity-100 group-data-[selected=true]/card:opacity-100 [@media(hover:none)]:opacity-100",
            dense ? "opacity-0" : "opacity-40"
          )}
        >
          {row && !dense && (task.status === "todo" || task.status === "doing") && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              onClick={(e) => {
                e.stopPropagation()
                actions.setStatus(task.id, task.status === "doing" ? "todo" : "doing")
              }}
            >
              {task.status === "doing" ? (
                <>
                  <Pause /> Pause
                </>
              ) : (
                <>
                  <Play /> Start
                </>
              )}
            </Button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="push to next day"
                onClick={(e) => {
                  e.stopPropagation()
                  actions.push(task.id, 1)
                }}
              >
                <ArrowRight />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              next day <Hint>&gt;</Hint>
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="open details"
                onClick={(e) => {
                  e.stopPropagation()
                  open(task.id)
                }}
              >
                <CornerDownLeft />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              details <Hint>↵</Hint>
            </TooltipContent>
          </Tooltip>
          <TaskMenuButton task={task} />
        </div>
      )}
    </div>
  )

  if (readOnly) return body

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onContextMenu={() => select(task.id)}>
        {body}
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <TaskMenuItems task={task} kit="context" />
      </ContextMenuContent>
    </ContextMenu>
  )
}

function Meta({
  task,
  showDay,
  showSource,
  slipped,
  openDeps,
  depsCount,
  blocks,
  today,
  row
}: {
  task: Task
  showDay?: boolean
  showSource?: boolean
  slipped: boolean
  openDeps: ReadonlyArray<Task>
  depsCount: number
  blocks: number
  today: string
  row?: boolean
}) {
  const bits: Array<React.ReactNode> = []
  // In today's list, "in progress" already has its own group.
  if (task.status !== "todo" && task.status !== "done" && !(row && task.status === "doing")) {
    bits.push(
      <span key="st" className={cn("font-bold", STATUS_META[task.status].text)}>
        {STATUS_LABEL[task.status]}
      </span>
    )
  }
  if (slipped) {
    bits.push(
      <span key="slip" className="font-bold text-st-waiting" title={`Moved from an earlier day ${task.slip}×`}>
        carried over {task.slip}×
      </span>
    )
  }
  if (showDay && task.day) bits.push(<span key="day">{relativeDay(task.day, today)}</span>)
  for (const t of task.tags) bits.push(<span key={t} className="text-primary">{t}</span>)
  for (const p of task.people) bits.push(<span key={p} className="text-foreground/75">{p}</span>)
  if (openDeps.length > 0) {
    bits.push(
      <span key="dep" className="text-st-blocked" title={openDeps.map((d) => d.title).join(", ")}>
        waits for “{openDeps[0]!.title.length > 26 ? `${openDeps[0]!.title.slice(0, 25)}…` : openDeps[0]!.title}”{openDeps.length > 1 ? ` +${openDeps.length - 1}` : ""}
      </span>
    )
  } else if (depsCount > 0 && !isClosed(task.status)) {
    bits.push(<span key="dep-ok">ready: what it waited for is done</span>)
  }
  if (blocks > 0 && !isClosed(task.status)) bits.push(<span key="blk" className="text-foreground/75">holds up {blocks}</span>)
  if (showSource && task.sourceNoteTitle) bits.push(<span key="src" className="italic">from {task.sourceNoteTitle || "a note"}</span>)
  const steps = countSteps(task.notes)
  if (steps.total > 0) {
    bits.push(
      <span key="steps" className={cn("inline-flex items-center gap-1", steps.done === steps.total && "text-st-done")} title={`${steps.done} of ${steps.total} steps done`}>
        <ListChecks className="size-3.5" aria-hidden />
        {steps.done}/{steps.total}
      </span>
    )
  }
  if (bits.length === 0) return null
  return <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0 text-[0.8rem] leading-5 text-muted-foreground">{bits}</div>
}

/** Caps the description at a few lines, fading the cut only when something is hidden. */
function Excerpt({ lines, children }: { lines: 2 | 3; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el) setCut(el.scrollHeight > el.clientHeight + 1)
  })
  return (
    <div
      ref={ref}
      data-slot="excerpt"
      className={cn(
        "mt-0.5 overflow-hidden text-[0.88rem] leading-[1.4] text-foreground/65",
        lines === 3 ? "max-h-[4.2em]" : "max-h-[2.8em]",
        cut && "[mask-image:linear-gradient(to_bottom,black_calc(100%-1.2em),transparent)]"
      )}
    >
      {children}
    </div>
  )
}
