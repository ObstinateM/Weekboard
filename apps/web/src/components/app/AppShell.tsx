import { Archive, CalendarCheck2, ChevronsUpDown, Eye, History, KanbanSquare, KeyRound, Keyboard, LogOut, Moon, NotebookPen, Plus, Search, Trash2, Users } from "lucide-react"
import { type ReactNode, useEffect } from "react"
import { Link, useLocation } from "wouter"
import { isClosed, relativeDay } from "@weekboard/domain"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { Keys } from "./Keys"
import { Separator } from "@/components/ui/separator"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger
} from "@/components/ui/sidebar"
import { useKeyboard } from "@/hooks/useKeyboard"
import { useNewNote } from "@/hooks/useNewNote"
import { logout } from "@/lib/api"
import { useMe, useNotes, useSettings, useTaskActions, useTasks, useViewActions, useViews } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { ApiTokensDialog } from "./ApiTokensDialog"
import { AreaDot, AreaFilterSwitch, ScreenShareBanner, ScreenShareButton } from "./Area"
import { CaptureDialog } from "./CaptureDialog"
import { CommandPalette } from "./CommandPalette"
import { HelpDialog } from "./HelpDialog"
import { TaskSheet } from "./TaskSheet"
import { toggleTheme } from "./theme"
import { cn } from "@/lib/utils"

const NAV = [
  { href: "/", label: "today", icon: CalendarCheck2, keys: "g t" },
  { href: "/board", label: "board", icon: KanbanSquare, keys: "g b" },
  { href: "/history", label: "history", icon: History, keys: "g h" },
  { href: "/notes", label: "notes", icon: NotebookPen, keys: "g n" },
  { href: "/archive", label: "archive", icon: Archive, keys: "g a" }
] as const

export function AppShell({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation()
  const { data: me } = useMe()
  const { data: tasks = [] } = useTasks()
  const { data: views = [] } = useViews()
  const { data: notes = [] } = useNotes()
  const viewActions = useViewActions()
  const actions = useTaskActions()
  const settings = useSettings()
  const filter = useUi((s) => s.filter)
  const setFilter = useUi((s) => s.setFilter)
  const setBoard = useUi((s) => s.setBoard)
  const activeViewId = useUi((s) => s.activeViewId)
  const capture = useUi((s) => s.capture)
  const setOverlay = useUi((s) => s.setOverlay)
  const vim = useUi((s) => s.vim)
  const setVim = useUi((s) => s.setVim)
  const screenShare = useUi((s) => s.screenShare)

  useEffect(() => {
    document.title = screenShare ? "weekboard · work" : "weekboard"
  }, [screenShare])

  const newNote = useNewNote()

  useKeyboard({ onNewNote: newNote })

  const todayCount = tasks.filter((t) => !isClosed(t.status) && t.day !== null && t.day <= actions.today).length
  const recentNotes = notes.slice(0, 4)
  const section = location === "/" ? "today" : location.split("/")[1] ?? ""

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon" className="border-sidebar-border">
        <SidebarHeader>
          <Link href="/" className="flex items-center gap-2 px-1.5 py-1">
            <span className="grid size-7 shrink-0 place-items-center rounded-sm bg-primary font-bold text-primary-foreground">›_</span>
            <span className="truncate text-[1.15rem] font-bold tracking-tight group-data-[collapsible=icon]:hidden">weekboard</span>
          </Link>
        </SidebarHeader>
        <SidebarContent className="scrollbar-thin">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {NAV.map((item) => {
                  const active = item.href === "/" ? location === "/" : location.startsWith(item.href)
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={`${item.label} · ${item.keys}`}>
                        <Link href={item.href}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {item.href === "/" && todayCount > 0 ? (
                        <SidebarMenuBadge className="font-bold text-primary">{todayCount}</SidebarMenuBadge>
                      ) : (
                        <SidebarMenuBadge className="opacity-0 transition-opacity group-hover/menu-item:opacity-100">
                          <Keys combo={item.keys} />
                        </SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {views.length > 0 && (
            <SidebarGroup>
              <SidebarGroupLabel className="label">saved views</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {views.map((v) => (
                    <SidebarMenuItem key={v.id}>
                      <SidebarMenuButton
                        isActive={activeViewId === v.id && location.startsWith("/board")}
                        tooltip={v.name}
                        onClick={() => {
                          setBoard({ groupBy: v.groupBy, filter: v.filter, hideDone: v.hideDone, blockersOnly: v.blockersOnly, activeViewId: v.id })
                          setFilter(v.filter)
                          navigate(v.canEdit ? "/board" : `/board/shared/${v.id}`)
                        }}
                      >
                        {v.canEdit ? <Eye /> : <Users />}
                        <span className="truncate">{v.name}</span>
                        {!v.canEdit && <span className="ml-auto truncate text-[0.75rem] text-muted-foreground">{v.ownerName}</span>}
                      </SidebarMenuButton>
                      {v.canEdit && (
                        <SidebarMenuAction showOnHover aria-label={`delete view ${v.name}`} onClick={() => viewActions.remove.mutate(v.id)}>
                          <Trash2 />
                        </SidebarMenuAction>
                      )}
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}

          {recentNotes.length > 0 && (
            <SidebarGroup className="group-data-[collapsible=icon]:hidden">
              <SidebarGroupLabel className="label">recent notes</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {recentNotes.map((n) => (
                    <SidebarMenuItem key={n.id}>
                      <SidebarMenuButton asChild isActive={location === `/notes/${n.id}`} size="sm">
                        <Link href={`/notes/${n.id}`}>
                          <span className="truncate">{n.title || "untitled"}</span>
                          <span className="ml-auto shrink-0 text-[0.75rem] text-muted-foreground">{relativeDay(n.date, actions.today)}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                    <Avatar className="size-7 rounded-sm">
                      <AvatarFallback className="rounded-sm bg-sidebar-accent text-[0.7rem] font-bold">{(me?.name ?? "?").slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="grid min-w-0 flex-1 leading-tight">
                      <span className="truncate">{me?.name}</span>
                      <span className="truncate text-[0.75rem] text-muted-foreground">{me?.email}</span>
                    </div>
                    <ChevronsUpDown className="ml-auto size-4" />
                  </SidebarMenuButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="w-60">
                  <DropdownMenuLabel className="label">account</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>unfinished tasks</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-56">
                      <DropdownMenuRadioGroup value={me?.carryMode ?? "auto"} onValueChange={(v) => settings.mutate({ carryMode: v as "auto" | "tray" })}>
                        <DropdownMenuRadioItem value="auto">roll into today</DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="tray">wait in a triage tray</DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>new tasks go to</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-56">
                      <DropdownMenuLabel className="text-[0.8rem] font-normal text-muted-foreground">when all is shown; otherwise the shown area</DropdownMenuLabel>
                      <DropdownMenuRadioGroup value={me?.defaultArea ?? "work"} onValueChange={(v) => settings.mutate({ defaultArea: v as "work" | "personal" })}>
                        <DropdownMenuRadioItem value="work">
                          <AreaDot area="work" /> work
                        </DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="personal">
                          <AreaDot area="personal" /> personal
                        </DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuCheckboxItem checked={vim} onCheckedChange={setVim}>
                    vim keys in notes
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuItem onSelect={toggleTheme}>
                    <Moon /> light / dark
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setOverlay("help")}>
                    <Keyboard /> keys <DropdownMenuShortcut>?</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setOverlay("api-tokens")}>
                    <KeyRound /> api tokens
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void logout()}>
                    <LogOut /> sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 bg-transparent">
        <ScreenShareBanner />
        <header className={cn("sticky z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-md sm:px-4", screenShare ? "top-10" : "top-0")}>
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <Breadcrumb className="hidden sm:block">
            <BreadcrumbList className="text-[0.95rem]">
              <BreadcrumbItem>~</BreadcrumbItem>
              <BreadcrumbSeparator>/</BreadcrumbSeparator>
              <BreadcrumbItem>
                <BreadcrumbPage className="font-bold">{section}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <AreaFilterSwitch />
          <div className="ml-auto flex items-center gap-2">
            <ScreenShareButton />
            <InputGroup className="h-8 w-44 transition-[width] duration-200 focus-within:w-64 sm:w-56 sm:focus-within:w-72">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                id="filter"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value)
                  setBoard({ activeViewId: null })
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && filter) {
                    e.stopPropagation()
                    setFilter("")
                  }
                }}
                placeholder="filter #tag @who !status"
                aria-label="filter"
                autoComplete="off"
                spellCheck={false}
              />
              <InputGroupAddon align="inline-end">
                <Kbd>/</Kbd>
              </InputGroupAddon>
            </InputGroup>
            <Button size="sm" onClick={() => capture()} className="gap-1.5">
              <Plus /> <span className="hidden sm:inline">task</span> <Kbd className="hidden border-primary-foreground/30 bg-transparent text-primary-foreground/80 sm:inline-flex">c</Kbd>
            </Button>
          </div>
        </header>
        <div className="min-h-0 flex-1">{children}</div>
      </SidebarInset>

      <TaskSheet />
      <CaptureDialog />
      <CommandPalette onNewNote={newNote} />
      <HelpDialog />
      <ApiTokensDialog />
    </SidebarProvider>
  )
}
