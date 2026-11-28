import { Bookmark, Presentation, Share2, X } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { useParams } from "wouter"
import { filterArea, GROUP_BYS, type GroupBy, isClosed, shortDay, type Task } from "@weekboard/domain"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Hint } from "@/components/app/Keys"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DepArrows } from "@/components/app/DepArrows"
import { DropZone } from "@/components/app/DropZone"
import { ShareDialog } from "@/components/app/ShareDialog"
import { STATUS_META } from "@/components/app/status"
import { TaskCard } from "@/components/app/TaskCard"
import { useSharedBoard, useTaskActions, useTasks, useViewActions, useViews } from "@/lib/queries"
import { type AreaFilter, shownArea, useUi } from "@/lib/store"
import { useToday } from "@/lib/today"
import { cn } from "@/lib/utils"
import { groupTasks, visibleTasks } from "./board"

const GROUP_LABEL: Record<GroupBy, string> = { project: "Project", person: "Person", status: "Status", day: "Day" }

const withArea = (filter: string, area: AreaFilter) => (area === "all" || filterArea(filter) ? filter : `${filter} ~${area}`.trim())

export function BoardView() {
  const { data: tasks, isPending } = useTasks()
  const { data: views = [] } = useViews()
  const ui = useUi()
  const shown = shownArea(ui)
  const actions = useTaskActions()
  const viewActions = useViewActions()
  const [saveOpen, setSaveOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const all = tasks ?? []
  const activeView = views.find((v) => v.id === ui.activeViewId && v.canEdit)
  const dirty =
    !!activeView &&
    (activeView.groupBy !== ui.groupBy || activeView.filter !== ui.filter || activeView.hideDone !== ui.hideDone || activeView.blockersOnly !== ui.blockersOnly)

  const drop = (task: Task, key: string) => {
    const replaceFirst = (list: ReadonlyArray<string>) => (key ? [key, ...list.slice(1).filter((x) => x !== key)] : list.slice(1))
    if (ui.groupBy === "project") void actions.patch(task.id, { tags: replaceFirst(task.tags) })
    else if (ui.groupBy === "person") void actions.patch(task.id, { people: replaceFirst(task.people) })
    else if (ui.groupBy === "status") actions.setStatus(task.id, key as Task["status"])
    else if (key === "~none") actions.setDay(task.id, null)
    else if (key !== "~slipped") actions.setDay(task.id, key)
  }

  if (isPending) return <BoardSkeleton />

  return (
    <div className="p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <ToggleGroup
          type="single"
          value={ui.groupBy}
          onValueChange={(v) => v && ui.setBoard({ groupBy: v as GroupBy })}
          variant="outline"
          size="sm"
          aria-label="group by"
        >
          {GROUP_BYS.map((g) => (
            <ToggleGroupItem key={g} value={g} className="px-3">
              {GROUP_LABEL[g]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {ui.keyHints && (
          <span className="hidden text-[0.8rem] text-muted-foreground md:inline">
            <Hint>v</Hint> Cycle
          </span>
        )}
        <div className="flex items-center gap-2">
          <Switch id="hide-done" checked={ui.hideDone} onCheckedChange={(v) => ui.setBoard({ hideDone: v })} />
          <Label htmlFor="hide-done" className="font-normal">Hide done</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="blockers" checked={ui.blockersOnly} onCheckedChange={(v) => ui.setBoard({ blockersOnly: v })} />
          <Label htmlFor="blockers" className="font-normal">Blockers only</Label>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {activeView ? (
            <>
              <Badge variant="outline" className="gap-1.5 py-0.5">
                <Bookmark className="text-primary" /> {activeView.name}
                {dirty && <span className="text-st-waiting">· Edited</span>}
              </Badge>
              {dirty && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    viewActions.update.mutate({
                      id: activeView.id,
                      patch: { groupBy: ui.groupBy, filter: ui.filter, hideDone: ui.hideDone, blockersOnly: ui.blockersOnly }
                    })
                  }
                >
                  Update
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setShareOpen(true)}>
                <Share2 /> Share
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setSaveOpen(true)}>
              <Bookmark /> Save view
            </Button>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="sm" variant="outline" onClick={() => ui.setPresent(true)}>
                <Presentation /> Present
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Full screen, blockers first <Hint>p</Hint>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <Board tasks={all} groupBy={ui.groupBy} filter={ui.filter} hideDone={ui.hideDone} blockersOnly={ui.blockersOnly} onDrop={drop} />

      {ui.present && (
        <div className="fixed inset-0 z-40 animate-in overflow-auto bg-background p-6 duration-200 fade-in sm:p-10">
          <PresentHeader tasks={all.filter((t) => !isClosed(t.status))} subtitle={activeView?.name ?? ui.filter} onExit={() => ui.setPresent(false)} />
          <Board tasks={all} groupBy={ui.groupBy} filter={ui.filter} hideDone={ui.hideDone} blockersOnly={ui.blockersOnly} present readOnly />
        </div>
      )}

      <SaveViewDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        onSave={(name) =>
          viewActions.create.mutate(
            // Save what is on screen: an area shown alone goes into the filter, unless the filter already names one.
            { name, groupBy: ui.groupBy, filter: withArea(ui.filter, shown), hideDone: ui.hideDone, blockersOnly: ui.blockersOnly },
            {
              onSuccess: (v) => {
                ui.setBoard({ activeViewId: v.id })
                setSaveOpen(false)
              }
            }
          )
        }
      />
      {activeView && (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          title={activeView.name}
          kind="view"
          shares={activeView.shares}
          publicUrl={activeView.publicToken ? `${window.location.origin}/s/v/${activeView.publicToken}` : null}
          onShare={(email) => viewActions.share.mutateAsync({ id: activeView.id, email })}
          onUnshare={(email) => viewActions.unshare.mutate({ id: activeView.id, email })}
          onPublic={(enabled) => viewActions.publicLink.mutate({ id: activeView.id, enabled })}
          warning={
            filterArea(activeView.filter) === undefined ? (
              <>This board's filter has no area, so it shows personal tasks too. Add <code className="code">~work</code> to its filter to share work only.</>
            ) : undefined
          }
        />
      )}
    </div>
  )
}

export function SharedBoardView() {
  const { id } = useParams<{ id: string }>()
  const { data, isPending, error } = useSharedBoard(id ?? null)
  if (isPending) return <BoardSkeleton />
  if (error || !data) return <Missing />
  return (
    <div className="p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-baseline gap-3">
        <h1 className="text-[1.5rem] font-bold">{data.view.name}</h1>
        <span className="text-muted-foreground">Shared by {data.view.ownerName} · read-only</span>
      </div>
      <Board tasks={data.tasks} groupBy={data.view.groupBy} filter="" hideDone={data.view.hideDone} blockersOnly={data.view.blockersOnly} readOnly />
    </div>
  )
}

export function Board({
  tasks,
  groupBy,
  filter,
  hideDone,
  blockersOnly,
  onDrop,
  readOnly,
  present
}: {
  tasks: ReadonlyArray<Task>
  groupBy: GroupBy
  filter: string
  hideDone: boolean
  blockersOnly: boolean
  onDrop?: (task: Task, key: string) => void
  readOnly?: boolean
  present?: boolean
}) {
  const today = useToday()
  const container = useRef<HTMLDivElement>(null)
  const list = useMemo(() => visibleTasks(tasks, { filter, hideDone, blockersOnly, groupBy }), [tasks, filter, hideDone, blockersOnly, groupBy])
  const groups = useMemo(() => groupTasks(list, groupBy, today, hideDone), [list, groupBy, today, hideDone])
  const depsKey = list.map((t) => `${t.id}:${t.deps.join(",")}:${t.status}`).join("|")

  if (groups.length === 0) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyTitle>No task matches</EmptyTitle>
          <EmptyDescription>Clear the filter to see every task.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      <div
        ref={container}
        className={cn("relative grid items-start gap-x-10 gap-y-8", present ? "grid-cols-[repeat(auto-fill,minmax(330px,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(270px,1fr))]")}
      >
        {groups.map((g) => {
          const open = g.tasks.filter((t) => !isClosed(t.status)).length
          const blocked = g.tasks.filter((t) => t.status === "blocked").length
          const statusGroup = groupBy === "status" ? STATUS_META[g.key as Task["status"]] : undefined
          return (
            <DropZone key={g.key} as="div" data-col={g.key} onDropTask={(id) => onDrop?.(tasks.find((t) => t.id === id)!, g.key)} className="rounded-lg">
              <Card className="gap-0 rounded-lg bg-card/60 py-0 shadow-none">
                <CardHeader className="flex flex-row items-baseline gap-2 border-b border-border px-3 py-2.5 [.border-b]:pb-2.5">
                  <CardTitle className={cn("text-[1.05rem] font-bold", statusGroup?.text, g.key === "" && "text-muted-foreground")}>{g.label}</CardTitle>
                  <span className="ml-auto text-[0.8rem] text-muted-foreground">
                    {open} open{blocked > 0 && <span className="text-st-blocked"> · {blocked} blocked</span>}
                  </span>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 p-1.5">
                  {g.tasks.length > 0 ? (
                    g.tasks.map((t) => (
                      <TaskCard
                        key={t.id}
                        task={t}
                        all={tasks}
                        readOnly={readOnly}
                        showDay={groupBy !== "day"}
                        dim={present && (t.status === "todo" || t.status === "done")}
                      />
                    ))
                  ) : (
                    <p className="px-2 py-2 text-[0.85rem] text-muted-foreground/70">Drop a task here</p>
                  )}
                </CardContent>
              </Card>
            </DropZone>
          )
        })}
        <DepArrows container={container} tasks={list} deps={depsKey} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.8rem] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-6 border-t-[1.5px] border-dashed border-st-blocked" /> Waits on an open task
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-6 border-t-[1.5px] border-muted-foreground/60" /> Dependency done
        </span>
        {!readOnly && <span>Drag a card to another group to move it</span>}
      </div>
    </>
  )
}

function PresentHeader({ tasks, subtitle, onExit }: { tasks: ReadonlyArray<Task>; subtitle: string; onExit: () => void }) {
  const today = useToday()
  const count = (s: Task["status"]) => tasks.filter((t) => t.status === s).length
  return (
    <div className="mb-8 flex flex-wrap items-end gap-x-10 gap-y-4">
      <div>
        <p className="text-muted-foreground">
          {shortDay(today)}
          {subtitle ? ` · ${subtitle}` : ""}
        </p>
        <h1 className="text-[2.4rem] leading-none font-bold tracking-tight">
          Where things stand<span className="animate-caret text-primary">_</span>
        </h1>
      </div>
      <dl className="flex gap-8">
        {(["doing", "blocked", "waiting"] as const).map((s) => (
          <div key={s}>
            <dt className="text-muted-foreground">{s === "waiting" ? "Waiting on others" : s === "doing" ? "In progress" : "Blocked"}</dt>
            <dd className={cn("text-[2rem] leading-none font-bold", STATUS_META[s].text)}>{count(s)}</dd>
          </div>
        ))}
      </dl>
      <Button variant="outline" className="ml-auto" onClick={onExit}>
        <X /> Exit <Hint>esc</Hint>
      </Button>
    </div>
  )
}

function SaveViewDialog({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (name: string) => void }) {
  const [name, setName] = useState("")
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Save this view</DialogTitle>
          <DialogDescription>Keeps the grouping, filter and toggles. You can share it afterwards.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) onSave(name.trim())
          }}
          className="flex flex-col gap-4"
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Launch blockers" aria-label="view name" />
          <DialogFooter>
            <Button type="submit" disabled={!name.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function BoardSkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-8 p-6">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-48" />
      ))}
    </div>
  )
}

function Missing() {
  return (
    <Empty className="m-6 border border-dashed">
      <EmptyHeader>
        <EmptyTitle>This view is gone</EmptyTitle>
        <EmptyDescription>It was deleted, or it is no longer shared with you.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
