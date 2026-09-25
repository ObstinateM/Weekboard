import { ArrowRight, CornerDownLeft, FileText } from "lucide-react"
import type { DragEvent } from "react"
import { addDays, isClosed, relativeDay, type Task, TASK_STATUSES, weekday } from "@weekboard/domain"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useTaskActions } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"
import { STATUS_META, StatusGlyph } from "./status"
import { CodeText } from "./CodeText"

const STATUS_KEYS: Record<string, string> = { todo: "1", doing: "2", blocked: "3", waiting: "4", done: "5", dropped: "6" }

interface Props {
  task: Task
  all: ReadonlyArray<Task>
  showDay?: boolean
  showSource?: boolean
  readOnly?: boolean
  dim?: boolean
}

export function TaskCard({ task, all, showDay, showSource = true, readOnly, dim }: Props) {
  const selected = useUi((s) => s.selected === task.id)
  const flash = useUi((s) => s.flash === task.id)
  const select = useUi((s) => s.select)
  const open = useUi((s) => s.open)
  const actions = useTaskActions()
  const { today } = actions

  const deps = task.deps.map((id) => all.find((t) => t.id === id)).filter((t): t is Task => !!t)
  const openDeps = deps.filter((d) => !isClosed(d.status))
  const blocks = all.filter((t) => t.deps.includes(task.id) && !isClosed(t.status))
  const closed = isClosed(task.status)
  const slipped = !closed && task.slip > 0 && (!task.day || task.day <= today)
  const nextMonday = addDays(today, ((8 - weekday(today)) % 7) || 7)

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData("text/task", task.id)
    e.dataTransfer.effectAllowed = "move"
    select(task.id)
  }

  const statusItems = (Group: typeof DropdownMenuRadioGroup | typeof ContextMenuRadioGroup, Item: typeof DropdownMenuRadioItem | typeof ContextMenuRadioItem, Shortcut: typeof DropdownMenuShortcut) => (
    <Group value={task.status} onValueChange={(v) => actions.setStatus(task.id, v as Task["status"])}>
      {TASK_STATUSES.map((s) => (
        <Item key={s} value={s} className="gap-2">
          <StatusGlyph status={s} className="animate-none" />
          <span className={cn(STATUS_META[s].text)}>{s}</span>
          <Shortcut>{STATUS_KEYS[s]}</Shortcut>
        </Item>
      ))}
    </Group>
  )

  const body = (
    <div
      data-task-card={task.id}
      data-selected={selected}
      draggable={!readOnly}
      onDragStart={onDragStart}
      onClick={() => select(task.id)}
      onDoubleClick={() => !readOnly && open(task.id)}
      className={cn(
        "group/card relative flex animate-rise items-start gap-1.5 rounded-md border border-transparent bg-card/70 py-1.5 pr-2 pl-1 transition-[border-color,background-color,opacity,box-shadow] duration-150",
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
              aria-label={`status: ${task.status}`}
            >
              <StatusGlyph status={task.status} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44" onCloseAutoFocus={(e) => e.preventDefault()}>
            <DropdownMenuLabel className="label">status</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {statusItems(DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut)}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <div className="min-w-0 flex-1">
        <div className="leading-snug break-words">
          <span className={cn("strike", closed && "text-muted-foreground")} data-on={closed}>
            <CodeText text={task.title} />
          </span>
        </div>
        <Meta task={task} showDay={showDay} showSource={showSource} slipped={slipped} openDeps={openDeps} depsCount={deps.length} blocks={blocks.length} today={today} />
      </div>

      {!readOnly && (
        <div className="flex shrink-0 translate-x-1 items-center gap-0.5 opacity-0 transition-all duration-150 group-hover/card:translate-x-0 group-hover/card:opacity-100 group-data-[selected=true]/card:translate-x-0 group-data-[selected=true]/card:opacity-100 [@media(hover:none)]:opacity-100">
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
              next day <Kbd>&gt;</Kbd>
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
              details <Kbd>↵</Kbd>
            </TooltipContent>
          </Tooltip>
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
        <ContextMenuLabel className="label truncate">{task.title}</ContextMenuLabel>
        <ContextMenuSeparator />
        {statusItems(ContextMenuRadioGroup, ContextMenuRadioItem, ContextMenuShortcut)}
        <ContextMenuSeparator />
        <ContextMenuSub>
          <ContextMenuSubTrigger>move to…</ContextMenuSubTrigger>
          <ContextMenuSubContent className="w-44">
            <ContextMenuItem onSelect={() => actions.setDay(task.id, today)}>
              today <ContextMenuShortcut>t</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.setDay(task.id, addDays(today, 1))}>
              tomorrow <ContextMenuShortcut>&gt;</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.setDay(task.id, nextMonday)}>next monday</ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.setDay(task.id, null)}>inbox</ContextMenuItem>
          </ContextMenuSubContent>
        </ContextMenuSub>
        <ContextMenuItem onSelect={() => open(task.id)}>
          details <ContextMenuShortcut>↵</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => actions.archive(task.id)}>
          archive <ContextMenuShortcut>⌫</ContextMenuShortcut>
        </ContextMenuItem>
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
  today
}: {
  task: Task
  showDay?: boolean
  showSource?: boolean
  slipped: boolean
  openDeps: ReadonlyArray<Task>
  depsCount: number
  blocks: number
  today: string
}) {
  const bits: Array<React.ReactNode> = []
  if (task.status !== "todo" && task.status !== "done") {
    bits.push(
      <span key="st" className={cn("font-bold", STATUS_META[task.status].text)}>
        {task.status}
      </span>
    )
  }
  if (slipped) {
    bits.push(
      <span key="slip" className="font-bold text-st-waiting" title={`carried over ${task.slip}×`}>
        ↻{task.slip}
      </span>
    )
  }
  if (showDay && task.day) bits.push(<span key="day">{relativeDay(task.day, today)}</span>)
  for (const t of task.tags) bits.push(<span key={t} className="text-primary">{t}</span>)
  for (const p of task.people) bits.push(<span key={p} className="text-foreground/75">{p}</span>)
  if (openDeps.length > 0) {
    bits.push(
      <span key="dep" className="text-st-blocked" title={openDeps.map((d) => d.title).join(", ")}>
        after “{openDeps[0]!.title.length > 26 ? `${openDeps[0]!.title.slice(0, 25)}…` : openDeps[0]!.title}”{openDeps.length > 1 ? ` +${openDeps.length - 1}` : ""}
      </span>
    )
  } else if (depsCount > 0 && !isClosed(task.status)) {
    bits.push(<span key="dep-ok">deps done</span>)
  }
  if (blocks > 0 && !isClosed(task.status)) bits.push(<span key="blk" className="text-foreground/75">blocks {blocks}</span>)
  if (showSource && task.sourceNoteTitle) bits.push(<span key="src" className="italic">from {task.sourceNoteTitle || "note"}</span>)
  if (task.notes) bits.push(<FileText key="notes" className="size-3.5" aria-label="has notes" />)
  if (bits.length === 0) return null
  return <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0 text-[0.8rem] leading-5 text-muted-foreground">{bits}</div>
}
