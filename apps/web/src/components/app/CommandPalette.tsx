import { useLocation } from "wouter"
import { isClosed } from "@weekboard/domain"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator
} from "@/components/ui/command"
import { useNewNote } from "@/hooks/useNewNote"
import { logout } from "@/lib/api"
import { useMe, useNotes, useSettings, useTasks, useViews } from "@/lib/queries"
import { type AreaFilter, useUi } from "@/lib/store"
import { Keys } from "./Keys"
import { StatusGlyph } from "./status"
import { toggleTheme } from "./theme"
import { CodeText } from "./CodeText"

const AREA_FILTERS: ReadonlyArray<AreaFilter> = ["all", "work", "personal"]

export function CommandPalette({ onNewNote }: { onNewNote: () => void }) {
  const overlay = useUi((s) => s.overlay)
  const setOverlay = useUi((s) => s.setOverlay)
  const capture = useUi((s) => s.capture)
  const openTask = useUi((s) => s.open)
  const setBoard = useUi((s) => s.setBoard)
  const vim = useUi((s) => s.vim)
  const setVim = useUi((s) => s.setVim)
  const keyHints = useUi((s) => s.keyHints)
  const setKeyHints = useUi((s) => s.setKeyHints)
  const area = useUi((s) => s.area)
  const setArea = useUi((s) => s.setArea)
  const screenShare = useUi((s) => s.screenShare)
  const setScreenShare = useUi((s) => s.setScreenShare)
  const [, navigate] = useLocation()
  const { data: tasks = [] } = useTasks()
  const { data: notes = [] } = useNotes()
  const { data: views = [] } = useViews()
  const { data: me } = useMe()
  const settings = useSettings()
  const setDaily = useUi((s) => s.setDaily)
  const newRetro = useNewNote("retro")

  const run = (fn: () => void) => {
    setOverlay(null)
    fn()
  }

  return (
    <CommandDialog open={overlay === "palette"} onOpenChange={(o) => !o && setOverlay(null)} showCloseButton={false} className="top-[18%] translate-y-0 sm:max-w-xl">
      <CommandInput placeholder="Type a command, task or note…" />
      <CommandList className="max-h-[55vh] scrollbar-thin">
        <CommandEmpty>Nothing matches</CommandEmpty>
        <CommandGroup heading="Go to">
          <CommandItem onSelect={() => run(() => navigate("/"))}>
            Today <Keys always combo="g t" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/board"))}>
            Board <Keys always combo="g b" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/history"))}>
            History <Keys always combo="g h" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/notes"))}>
            Meeting notes <Keys always combo="g n" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => navigate("/archive"))}>
            Archive <Keys always combo="g a" className="ml-auto" />
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => run(() => capture())}>
            New task <Keys always combo="c" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(onNewNote)}>
            New meeting note <Keys always combo="n" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => setDaily(true))}>
            Daily <Keys always combo="D" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => setOverlay("retro-point"))}>
            Note for the retro <Keys always combo="R" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(newRetro)}>New retro</CommandItem>
          <CommandItem onSelect={() => run(() => setScreenShare(!screenShare))}>
            Screen sharing: turn {screenShare ? "off" : "on"} <Keys always combo="P" className="ml-auto" />
          </CommandItem>
          {!screenShare &&
            AREA_FILTERS.filter((a) => a !== area).map((a) => (
              <CommandItem key={a} onSelect={() => run(() => setArea(a))}>
                Show {a === "all" ? "all areas" : `only ${a}`}
              </CommandItem>
            ))}
          {me && (
            <CommandItem onSelect={() => run(() => settings.mutate({ defaultArea: me.defaultArea === "work" ? "personal" : "work" }))}>
              New tasks go to {me.defaultArea === "work" ? "personal" : "work"} by default
            </CommandItem>
          )}
          <CommandItem onSelect={() => run(() => setKeyHints(!keyHints))}>Keyboard hints: turn {keyHints ? "off" : "on"}</CommandItem>
          <CommandItem onSelect={() => run(toggleTheme)}>Switch light / dark</CommandItem>
          <CommandItem onSelect={() => run(() => setVim(!vim))}>Vim keys in notes: turn {vim ? "off" : "on"}</CommandItem>
          {me && (
            <CommandItem onSelect={() => run(() => settings.mutate({ carryMode: me.carryMode === "auto" ? "tray" : "auto" }))}>
              Unfinished tasks: {me.carryMode === "auto" ? "use a triage tray" : "roll into today"}
            </CommandItem>
          )}
          <CommandItem onSelect={() => run(() => setOverlay("help"))}>
            Keyboard shortcuts <Keys always combo="?" className="ml-auto" />
          </CommandItem>
          <CommandItem onSelect={() => run(() => setOverlay("api-tokens"))}>API tokens for agents and scripts</CommandItem>
          <CommandItem onSelect={() => run(() => void logout())}>Sign out</CommandItem>
        </CommandGroup>
        {views.length > 0 && (
          <CommandGroup heading="Views">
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
        <CommandGroup heading="Tasks">
          {tasks
            .filter((t) => !isClosed(t.status))
            .map((t) => (
              <CommandItem key={t.id} value={`task ${t.title} ${t.tags.join(" ")} ${t.people.join(" ")} ${t.id}`} onSelect={() => run(() => openTask(t.id))}>
                <StatusGlyph status={t.status} className="animate-none" />
                <span className="truncate"><CodeText text={t.title} /></span>
                <span className="ml-auto shrink-0 text-muted-foreground">{t.tags[0]}</span>
              </CommandItem>
            ))}
        </CommandGroup>
        <CommandGroup heading="Notes">
          {notes.map((n) => (
            <CommandItem key={n.id} value={`note ${n.title} ${n.date} ${n.id}`} onSelect={() => run(() => navigate(`/notes/${n.id}`))}>
              <span className="truncate">{n.title || "Untitled"}</span>
              <span className="ml-auto shrink-0 text-muted-foreground">{n.date}</span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
