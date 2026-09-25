import { useLocation } from "wouter"
import { isClosed } from "@weekboard/domain"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut
} from "@/components/ui/command"
import { logout } from "@/lib/api"
import { useMe, useNotes, useSettings, useTasks, useViews } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { StatusGlyph } from "./status"
import { toggleTheme } from "./theme"

export function CommandPalette({ onNewNote }: { onNewNote: () => void }) {
  const overlay = useUi((s) => s.overlay)
  const setOverlay = useUi((s) => s.setOverlay)
  const capture = useUi((s) => s.capture)
  const openTask = useUi((s) => s.open)
  const setBoard = useUi((s) => s.setBoard)
  const [, navigate] = useLocation()
  const { data: tasks = [] } = useTasks()
  const { data: notes = [] } = useNotes()
  const { data: views = [] } = useViews()
  const { data: me } = useMe()
  const settings = useSettings()

  const run = (fn: () => void) => {
    setOverlay(null)
    fn()
  }

  return (
    <CommandDialog open={overlay === "palette"} onOpenChange={(o) => !o && setOverlay(null)} showCloseButton={false} className="top-[18%] translate-y-0 sm:max-w-xl">
      <CommandInput placeholder=":command, task or note…" />
      <CommandList className="max-h-[55vh] scrollbar-thin">
        <CommandEmpty>nothing matches</CommandEmpty>
        <CommandGroup heading="go">
          <CommandItem onSelect={() => run(() => navigate("/"))}>
            today <CommandShortcut>g t</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/board"))}>
            board <CommandShortcut>g b</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/notes"))}>
            notes <CommandShortcut>g n</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/archive"))}>
            archive <CommandShortcut>g a</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="do">
          <CommandItem onSelect={() => run(() => capture())}>
            new task <CommandShortcut>c</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(onNewNote)}>
            new meeting note <CommandShortcut>n</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(toggleTheme)}>switch light / dark</CommandItem>
          {me && (
            <CommandItem onSelect={() => run(() => settings.mutate(me.carryMode === "auto" ? "tray" : "auto"))}>
              unfinished tasks: {me.carryMode === "auto" ? "use a triage tray" : "roll into today"}
            </CommandItem>
          )}
          <CommandItem onSelect={() => run(() => setOverlay("help"))}>
            keys <CommandShortcut>?</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(() => void logout())}>sign out</CommandItem>
        </CommandGroup>
        {views.length > 0 && (
          <CommandGroup heading="views">
            {views.map((v) => (
              <CommandItem
                key={v.id}
                value={`view ${v.name}`}
                onSelect={() =>
                  run(() => {
                    setBoard({ groupBy: v.groupBy, filter: v.filter, hideDone: v.hideDone, blockersOnly: v.blockersOnly, activeViewId: v.id })
                    navigate(v.canEdit ? "/board" : `/board/shared/${v.id}`)
                  })
                }
              >
                {v.name}
                {!v.canEdit && <span className="text-muted-foreground">· {v.ownerName}</span>}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandSeparator />
        <CommandGroup heading="tasks">
          {tasks
            .filter((t) => !isClosed(t.status))
            .map((t) => (
              <CommandItem key={t.id} value={`task ${t.title} ${t.tags.join(" ")} ${t.people.join(" ")} ${t.id}`} onSelect={() => run(() => openTask(t.id))}>
                <StatusGlyph status={t.status} className="animate-none" />
                <span className="truncate">{t.title}</span>
                <span className="ml-auto shrink-0 text-muted-foreground">{t.tags[0]}</span>
              </CommandItem>
            ))}
        </CommandGroup>
        <CommandGroup heading="notes">
          {notes.map((n) => (
            <CommandItem key={n.id} value={`note ${n.title} ${n.date} ${n.id}`} onSelect={() => run(() => navigate(`/notes/${n.id}`))}>
              <span className="truncate">{n.title || "untitled"}</span>
              <span className="ml-auto shrink-0 text-muted-foreground">{n.date}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
