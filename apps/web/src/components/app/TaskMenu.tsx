import { Ellipsis } from "lucide-react"
import { addDays, shortDay, type Task, TASK_STATUSES, weekday } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import {
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { useTaskActions } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AreaDot } from "./Area"
import { STATUS_LABEL, STATUS_META, StatusGlyph } from "./status"

const KITS = {
  context: {
    Item: ContextMenuItem,
    Label: ContextMenuLabel,
    RadioGroup: ContextMenuRadioGroup,
    RadioItem: ContextMenuRadioItem,
    Separator: ContextMenuSeparator,
    Shortcut: ContextMenuShortcut,
    Sub: ContextMenuSub,
    SubContent: ContextMenuSubContent,
    SubTrigger: ContextMenuSubTrigger
  },
  dropdown: {
    Item: DropdownMenuItem,
    Label: DropdownMenuLabel,
    RadioGroup: DropdownMenuRadioGroup,
    RadioItem: DropdownMenuRadioItem,
    Separator: DropdownMenuSeparator,
    Shortcut: DropdownMenuShortcut,
    Sub: DropdownMenuSub,
    SubContent: DropdownMenuSubContent,
    SubTrigger: DropdownMenuSubTrigger
  }
} as const

type Kit = keyof typeof KITS

const STATUS_KEYS: Record<string, string> = { todo: "1", doing: "2", blocked: "3", waiting: "4", done: "5", dropped: "6" }
// Yesterday has its own entry; these reach back far enough to cover a long weekend.
const EARLIER = [2, 3, 4, 5, 6] as const

export function TaskStatusItems({ task, kit }: { task: Task; kit: Kit }) {
  const { RadioGroup, RadioItem, Shortcut } = KITS[kit]
  const actions = useTaskActions()
  return (
    <RadioGroup value={task.status} onValueChange={(v) => actions.setStatus(task.id, v as Task["status"])}>
      {TASK_STATUSES.map((s) => (
        <RadioItem key={s} value={s} className="gap-2">
          <StatusGlyph status={s} className="animate-none" />
          <span className={cn(STATUS_META[s].text)}>{STATUS_LABEL[s]}</span>
          <Shortcut>{STATUS_KEYS[s]}</Shortcut>
        </RadioItem>
      ))}
    </RadioGroup>
  )
}

// Everything that can be done to one task, the same on right-click and behind the "…" button.
export function TaskMenuItems({ task, kit }: { task: Task; kit: Kit }) {
  const { Item, Label, Separator, Shortcut, Sub, SubContent, SubTrigger } = KITS[kit]
  const open = useUi((s) => s.open)
  const actions = useTaskActions()
  const { today } = actions
  const nextMonday = addDays(today, ((8 - weekday(today)) % 7) || 7)

  return (
    <>
      <Label className="label truncate">{task.title}</Label>
      <Separator />
      <TaskStatusItems task={task} kit={kit} />
      {task.status !== "done" && (
        <>
          <Separator />
          <Item onSelect={() => actions.setStatus(task.id, "done", addDays(today, -1))}>
            Done yesterday <Shortcut>X</Shortcut>
          </Item>
          <Sub>
            <SubTrigger>Done earlier…</SubTrigger>
            <SubContent className="w-40">
              {EARLIER.map((n) => {
                const day = addDays(today, -n)
                return (
                  <Item key={day} onSelect={() => actions.setStatus(task.id, "done", day)}>
                    {shortDay(day)}
                  </Item>
                )
              })}
            </SubContent>
          </Sub>
        </>
      )}
      <Separator />
      <Sub>
        <SubTrigger>Move to…</SubTrigger>
        <SubContent className="w-44">
          <Item onSelect={() => actions.setDay(task.id, today)}>
            Today <Shortcut>t</Shortcut>
          </Item>
          <Item onSelect={() => actions.setDay(task.id, addDays(today, 1))}>
            Tomorrow <Shortcut>&gt;</Shortcut>
          </Item>
          <Item onSelect={() => actions.setDay(task.id, nextMonday)}>Next Monday</Item>
          <Item onSelect={() => actions.setDay(task.id, null)}>Inbox</Item>
        </SubContent>
      </Sub>
      <Item onSelect={() => actions.setArea(task.id, task.area === "work" ? "personal" : "work")}>
        <AreaDot area={task.area === "work" ? "personal" : "work"} /> Move to {task.area === "work" ? "personal" : "work"} <Shortcut>A</Shortcut>
      </Item>
      <Item onSelect={() => open(task.id)}>
        Details <Shortcut>↵</Shortcut>
      </Item>
      <Separator />
      <Item onSelect={() => actions.archive(task.id)}>
        Archive <Shortcut>⌫</Shortcut>
      </Item>
    </>
  )
}

export function TaskMenuButton({ task, className }: { task: Task; className?: string }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label="more actions" className={className}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52" onCloseAutoFocus={(e) => e.preventDefault()}>
        <TaskMenuItems task={task} kit="dropdown" />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
