import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useReducer } from "react"
import { toast } from "sonner"
import {
  addDays,
  type ApiToken,
  type Archive,
  type Area,
  type CarryMode,
  type History,
  isClosed,
  type Note,
  type NoteCreate,
  type NoteUpdate,
  type RetroPoint,
  relativeDay,
  type SavedView,
  type SharedBoard,
  type Task,
  type TaskStatus,
  type TaskUpdate,
  type ViewCreate,
  type ViewUpdate
} from "@weekboard/domain"
import { STATUS_LABEL } from "@/components/app/status"
import { api } from "./api"
import { type AreaFilter, useShownArea } from "./store"
import { useToday } from "./today"

export const keys = {
  me: ["me"] as const,
  tasks: ["tasks"] as const,
  notes: ["notes"] as const,
  views: ["views"] as const,
  noteTasks: (id: string) => ["note-tasks", id] as const,
  board: (id: string) => ["board", id] as const,
  archive: ["archive"] as const,
  history: (from: string, to: string) => ["history", from, to] as const,
  histories: ["history"] as const,
  taskEvents: (id: string) => ["task-events", id] as const,
  tokens: ["api-tokens"] as const,
  // The daily and the retro prep are computed on the server from tasks, notes and points: any change to those
  // invalidates the whole group.
  rituals: ["rituals"] as const,
  daily: (today: string) => ["rituals", "daily", today] as const,
  retro: (note: string, today: string) => ["rituals", "retro", note, today] as const,
  points: ["rituals", "points"] as const
}

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: () => api((c) => c.me.get()), retry: false, staleTime: 60_000 })
// The area filter applies here, on read, so every view, count and search sees the same tasks and notes.
// The cache keeps everything: mutations and optimistic updates never need to know about the filter.
type WithArea = { readonly area: Area }
const keepArea = <A extends WithArea>(area: AreaFilter) => (list: ReadonlyArray<A>) => (area === "all" ? list : list.filter((x) => x.area === area))
const SELECT_TASKS = { all: undefined, work: keepArea<Task>("work"), personal: keepArea<Task>("personal") }
const SELECT_NOTES = { all: undefined, work: keepArea<Note>("work"), personal: keepArea<Note>("personal") }
const historyIn = (area: Area) => (h: History) => {
  const tasks = h.tasks.filter((t) => t.area === area)
  const ids = new Set(tasks.map((t) => t.id))
  return { ...h, tasks, events: h.events.filter((e) => ids.has(e.taskId)) } as History
}
const SELECT_HISTORY = { all: undefined, work: historyIn("work"), personal: historyIn("personal") }
const archiveIn = (area: Area) => (a: Archive) => ({ ...a, tasks: a.tasks.filter((t) => t.area === area), notes: a.notes.filter((n) => n.area === area) }) as Archive
const SELECT_ARCHIVE = { all: undefined, work: archiveIn("work"), personal: archiveIn("personal") }
const boardIn = (area: Area) => (b: SharedBoard) => ({ ...b, tasks: b.tasks.filter((t) => t.area === area) }) as SharedBoard
const SELECT_BOARD = { all: undefined, work: boardIn("work"), personal: boardIn("personal") }

export const useTasks = () => useQuery({ queryKey: keys.tasks, queryFn: () => api((c) => c.tasks.list()), select: SELECT_TASKS[useShownArea()] })
export const useNotes = () => useQuery({ queryKey: keys.notes, queryFn: () => api((c) => c.notes.list()), select: SELECT_NOTES[useShownArea()] })
// Unfiltered: the daily and the retro are always work, whatever area the app shows.
export const useAllTasks = () => useQuery({ queryKey: keys.tasks, queryFn: () => api((c) => c.tasks.list()) })
export const useAllNotes = () => useQuery({ queryKey: keys.notes, queryFn: () => api((c) => c.notes.list()) })
export const useViews = () => useQuery({ queryKey: keys.views, queryFn: () => api((c) => c.views.list()) })
export const useNoteTasks = (id: string | null, enabled: boolean) =>
  useQuery({
    queryKey: keys.noteTasks(id ?? ""),
    queryFn: () => api((c) => c.notes.tasks({ params: { id: id! } })),
    enabled: enabled && !!id,
    select: SELECT_TASKS[useShownArea()]
  })
export const useArchive = () => useQuery({ queryKey: keys.archive, queryFn: () => api((c) => c.archive.list()), select: SELECT_ARCHIVE[useShownArea()] })
export const useHistory = (from: string, to: string) =>
  useQuery({
    queryKey: keys.history(from, to),
    queryFn: () => api((c) => c.tasks.history({ query: { from, to } })),
    placeholderData: (prev) => prev,
    select: SELECT_HISTORY[useShownArea()]
  })

// Not filtered by area: the daily and the retro are always work, whatever the app shows.
export const useDaily = (enabled: boolean) => {
  const today = useToday()
  return useQuery({ queryKey: keys.daily(today), queryFn: () => api((c) => c.rituals.daily({ query: { today } })), enabled })
}

export const useRetroPrep = (note: string, enabled: boolean) => {
  const today = useToday()
  return useQuery({
    queryKey: keys.retro(note, today),
    queryFn: () => api((c) => c.rituals.retro({ query: { today, note } })),
    enabled,
    retry: false
  })
}

export const useRetroPoints = (enabled = true) => useQuery({ queryKey: keys.points, queryFn: () => api((c) => c.rituals.points()), enabled })

export const useRetroPointActions = () => {
  const qc = useQueryClient()
  const today = useToday()
  return {
    add: useMutation({
      mutationFn: (text: string) => api((c) => c.rituals.addPoint({ payload: { text, day: today } })),
      onSuccess: (p) => {
        qc.setQueryData<ReadonlyArray<RetroPoint>>(keys.points, (list) => [...(list ?? []), p])
        void qc.invalidateQueries({ queryKey: keys.rituals })
      },
      onError: errorToast
    }),
    remove: useMutation({
      mutationFn: (id: string) => api((c) => c.rituals.removePoint({ params: { id } })),
      onSuccess: (_r, id) => {
        qc.setQueryData<ReadonlyArray<RetroPoint>>(keys.points, (list) => list?.filter((p) => p.id !== id))
        void qc.invalidateQueries({ queryKey: keys.rituals })
      },
      onError: errorToast
    })
  }
}

export const useTaskEvents = (id: string) => useQuery({ queryKey: keys.taskEvents(id), queryFn: () => api((c) => c.tasks.events({ params: { id } })) })

const historyTasks = (qc: ReturnType<typeof useQueryClient>) =>
  qc.getQueriesData<History>({ queryKey: keys.histories }).flatMap(([, h]) => h?.tasks ?? [])

const mapHistories = (qc: ReturnType<typeof useQueryClient>, f: (tasks: ReadonlyArray<Task>) => ReadonlyArray<Task>) =>
  qc.setQueriesData<History>({ queryKey: keys.histories }, (h) => (h ? ({ ...h, tasks: f(h.tasks) } as History) : h))

// The live task list plus whatever history pages are loaded, so tasks closed long ago can still be opened and edited.
export const useTaskPool = () => {
  const qc = useQueryClient()
  const { data: tasks = [] } = useTasks()
  const area = useShownArea()
  const [version, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => qc.getQueryCache().subscribe((e) => e.query.queryKey[0] === "history" && e.type === "updated" && bump()), [qc])
  return useMemo(() => {
    const ids = new Set(tasks.map((t) => t.id))
    return [...tasks, ...historyTasks(qc).filter((t) => (area === "all" || t.area === area) && !ids.has(t.id) && ids.add(t.id))]
  }, [tasks, qc, version, area])
}

export const useSharedBoard = (id: string | null) =>
  useQuery({ queryKey: keys.board(id ?? ""), queryFn: () => api((c) => c.views.board({ params: { id: id! } })), enabled: !!id, select: SELECT_BOARD[useShownArea()] })

const byFrequency = (lists: ReadonlyArray<ReadonlyArray<string>>) => {
  const counts = new Map<string, number>()
  for (const list of lists) for (const v of list) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v)
}

// Every tag and person already in use, most used first.
export const useKnownTokens = () => {
  const { data: tasks = [] } = useTasks()
  const { data: notes = [] } = useNotes()
  return useMemo(
    () => ({
      tags: byFrequency([...tasks.map((t) => t.tags), ...notes.map((n) => n.tags)]),
      people: byFrequency([...tasks.map((t) => t.people), ...notes.map((n) => n.people)])
    }),
    [tasks, notes]
  )
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const errorToast = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong")

const applyPatch = (t: Task, patch: TaskUpdate): Task => {
  const next = { ...t } as { -readonly [K in keyof Task]: Task[K] }
  if (patch.title !== undefined) next.title = patch.title
  if (patch.notes !== undefined) next.notes = patch.notes
  if (patch.tags !== undefined) next.tags = patch.tags
  if (patch.people !== undefined) next.people = patch.people
  if (patch.deps !== undefined) next.deps = patch.deps
  if (patch.day !== undefined) next.day = patch.day
  if (patch.area !== undefined) next.area = patch.area
  if (patch.carried) next.slip = t.slip + 1
  if (patch.status !== undefined && patch.status !== t.status) {
    next.status = patch.status
    if (patch.status === "done") {
      const doneOn = patch.doneOn ?? patch.today
      next.doneOn = doneOn
      if (!next.day || next.day < doneOn || doneOn < patch.today) next.day = doneOn
    } else next.doneOn = null
  }
  return next as Task
}

export const useTaskActions = () => {
  const qc = useQueryClient()
  const today = useToday()

  const patchMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TaskUpdate }) => api((c) => c.tasks.update({ params: { id }, payload: patch })),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: keys.tasks })
      const prev = qc.getQueryData<ReadonlyArray<Task>>(keys.tasks)
      qc.setQueryData<ReadonlyArray<Task>>(keys.tasks, (list) => list?.map((t) => (t.id === id ? applyPatch(t, patch) : t)))
      mapHistories(qc, (list) => list.map((t) => (t.id === id ? applyPatch(t, patch) : t)))
      return { prev }
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.tasks, ctx.prev)
      errorToast(e)
    },
    onSuccess: (task) => qc.setQueryData<ReadonlyArray<Task>>(keys.tasks, (list) => list?.map((t) => (t.id === task.id ? task : t))),
    onSettled: (_d, _e, { patch }) => {
      if (patch.status !== undefined || patch.deps !== undefined) void qc.invalidateQueries({ queryKey: keys.tasks })
      void qc.invalidateQueries({ queryKey: ["note-tasks"] })
      void qc.invalidateQueries({ queryKey: keys.histories })
      void qc.invalidateQueries({ queryKey: ["task-events"] })
      void qc.invalidateQueries({ queryKey: keys.rituals })
    }
  })

  const createMutation = useMutation({
    mutationFn: (input: Parameters<typeof createPayload>[0]) => api((c) => c.tasks.create({ payload: createPayload(input, today) })),
    onSuccess: (task) => {
      qc.setQueryData<ReadonlyArray<Task>>(keys.tasks, (list) => [...(list ?? []), task])
      void qc.invalidateQueries({ queryKey: keys.histories })
      void qc.invalidateQueries({ queryKey: keys.rituals })
    },
    onError: errorToast
  })

  const restoreMutation = useMutation({
    mutationFn: (id: string) => api((c) => c.archive.restoreTask({ params: { id } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.tasks })
      void qc.invalidateQueries({ queryKey: keys.archive })
      void qc.invalidateQueries({ queryKey: keys.histories })
      void qc.invalidateQueries({ queryKey: keys.rituals })
    },
    onError: errorToast
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => api((c) => c.tasks.remove({ params: { id } })),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: keys.tasks })
      const prev = qc.getQueryData<ReadonlyArray<Task>>(keys.tasks)
      qc.setQueryData<ReadonlyArray<Task>>(keys.tasks, (list) => list?.filter((t) => t.id !== id).map((t) => ({ ...t, deps: t.deps.filter((d) => d !== id) }) as Task))
      mapHistories(qc, (list) => list.filter((t) => t.id !== id))
      return { prev }
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.tasks, ctx.prev)
      errorToast(e)
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.tasks })
      void qc.invalidateQueries({ queryKey: keys.archive })
      void qc.invalidateQueries({ queryKey: keys.histories })
      void qc.invalidateQueries({ queryKey: keys.rituals })
    }
  })

  const find = (id: string) =>
    qc.getQueryData<ReadonlyArray<Task>>(keys.tasks)?.find((t) => t.id === id) ?? historyTasks(qc).find((t) => t.id === id)

  const patch = useCallback(
    (id: string, p: Omit<TaskUpdate, "today">) => patchMutation.mutateAsync({ id, patch: { ...p, today } }),
    [patchMutation, today]
  )

  const setStatus = useCallback(
    // `doneOn` files a task ticked off late on the earlier day it was finished.
    (id: string, status: TaskStatus, doneOn?: string) => {
      const t = find(id)
      if (!t || t.status === status) return
      const before = { status: t.status, day: t.day }
      const late = status === "done" && doneOn !== undefined && doneOn < today
      const label = late ? `Done ${relativeDay(doneOn, today)}` : status === "done" || status === "dropped" ? STATUS_LABEL[status] : `→ ${STATUS_LABEL[status]}`
      void patch(id, late ? { status, doneOn } : { status }).then(() =>
        toast(`${label} · ${t.title}`, { action: { label: "Undo", onClick: () => void patch(id, before) } })
      )
    },
    [patch, today]
  )

  const toggleDone = useCallback(
    (id: string) => {
      const t = find(id)
      if (!t) return
      setStatus(id, t.status === "done" ? "todo" : "done")
    },
    [setStatus]
  )

  const cycle = useCallback(
    (id: string) => {
      const order: ReadonlyArray<TaskStatus> = ["todo", "doing", "blocked", "waiting"]
      const t = find(id)
      if (!t) return
      const i = order.indexOf(t.status)
      setStatus(id, order[(i + 1) % order.length]!)
    },
    [setStatus]
  )

  const setDay = useCallback(
    (id: string, day: string | null, opts?: { carried?: boolean; quiet?: boolean }) => {
      const t = find(id)
      if (!t) return
      const reopen = t.status === "dropped" ? { status: "todo" as const } : {}
      void patch(id, { day, carried: opts?.carried, ...reopen })
      if (!opts?.quiet) toast(`${capitalise(relativeDay(day, today))} · ${t.title}`)
    },
    [patch, today]
  )

  const setArea = useCallback(
    (id: string, area: Area) => {
      const t = find(id)
      if (!t || t.area === area) return
      void patch(id, { area }).then(() => toast(`→ ${capitalise(area)} · ${t.title}`, { action: { label: "Undo", onClick: () => void patch(id, { area: t.area }) } }))
    },
    [patch]
  )

  const push = useCallback(
    (id: string, dir: 1 | -1) => {
      const t = find(id)
      if (!t) return
      if (dir > 0) setDay(id, addDays(t.day && t.day > today ? t.day : today, 1))
      else setDay(id, t.day && t.day > today ? addDays(t.day, -1) : null)
    },
    [setDay, today]
  )

  const archive = useCallback(
    (id: string) => {
      const t = find(id)
      void removeMutation.mutateAsync(id).then(() =>
        toast(`Archived · ${t?.title ?? "task"}`, { action: { label: "Undo", onClick: () => restoreMutation.mutate(id) } })
      )
    },
    [removeMutation, restoreMutation]
  )

  return {
    today,
    patch,
    setStatus,
    toggleDone,
    cycle,
    setDay,
    setArea,
    push,
    archive,
    create: createMutation.mutateAsync,
    find,
    isOpen: (t: Task) => !isClosed(t.status)
  }
}

const createPayload = (
  input: {
    title: string
    status?: TaskStatus
    area?: Area | undefined
    day?: string | null
    tags?: ReadonlyArray<string>
    people?: ReadonlyArray<string>
    deps?: ReadonlyArray<string>
  },
  today: string
) => ({ ...input, today })

export const useRollover = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (today: string) => api((c) => c.tasks.rollover({ payload: { today } })),
    onSuccess: (r) => {
      if (r.rolled > 0) {
        void qc.invalidateQueries({ queryKey: keys.tasks })
        void qc.invalidateQueries({ queryKey: keys.histories })
        void qc.invalidateQueries({ queryKey: keys.rituals })
        toast(`Carried ${r.rolled} unfinished task${r.rolled > 1 ? "s" : ""} into today`)
      }
    }
  })
}

export const useSettings = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (settings: { carryMode?: CarryMode; defaultArea?: Area }) => api((c) => c.me.settings({ payload: settings })),
    onSuccess: (me) => qc.setQueryData(keys.me, me),
    onError: errorToast
  })
}

export const useApiTokens = (enabled: boolean) =>
  useQuery({ queryKey: keys.tokens, queryFn: () => api((c) => c.tokens.list()), enabled })

export const useTokenActions = () => {
  const qc = useQueryClient()
  const create = useMutation({
    mutationFn: (name: string) => api((c) => c.tokens.create({ payload: { name } })),
    onSuccess: (created) => qc.setQueryData<ReadonlyArray<ApiToken>>(keys.tokens, (list) => [created.token, ...(list ?? [])]),
    onError: errorToast
  })
  const revoke = useMutation({
    mutationFn: (id: string) => api((c) => c.tokens.revoke({ params: { id } })),
    onSuccess: (_, id) => qc.setQueryData<ReadonlyArray<ApiToken>>(keys.tokens, (list) => (list ?? []).filter((t) => t.id !== id)),
    onError: errorToast
  })
  return { create, revoke }
}

export const useNoteActions = () => {
  const qc = useQueryClient()
  const setNote = (note: Note) =>
    qc.setQueryData<ReadonlyArray<Note>>(keys.notes, (list) => {
      if (!list) return [note]
      return list.some((n) => n.id === note.id) ? list.map((n) => (n.id === note.id ? note : n)) : [note, ...list]
    })
  const refreshTasks = () => {
    void qc.invalidateQueries({ queryKey: keys.tasks })
    void qc.invalidateQueries({ queryKey: ["note-tasks"] })
    void qc.invalidateQueries({ queryKey: keys.rituals })
  }
  return {
    create: useMutation({
      mutationFn: (input: NoteCreate) => api((c) => c.notes.create({ payload: input })),
      onSuccess: (n) => {
        setNote(n)
        refreshTasks()
      },
      onError: errorToast
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: NoteUpdate }) => api((c) => c.notes.update({ params: { id }, payload: patch })),
      onSuccess: (n, v) => {
        setNote(n)
        if (v.patch.text !== undefined || v.patch.date !== undefined || v.patch.area !== undefined || v.patch.kind !== undefined) refreshTasks()
      },
      onError: errorToast
    }),
    archive: useMutation({
      mutationFn: (id: string) => api((c) => c.notes.remove({ params: { id } })),
      onSuccess: (_r, id) => {
        const note = qc.getQueryData<ReadonlyArray<Note>>(keys.notes)?.find((n) => n.id === id)
        qc.setQueryData<ReadonlyArray<Note>>(keys.notes, (list) => list?.filter((n) => n.id !== id))
        refreshTasks()
        void qc.invalidateQueries({ queryKey: keys.archive })
        toast(`Archived · ${note?.title || "Untitled"}`, {
          action: {
            label: "Undo",
            onClick: () =>
              void api((c) => c.archive.restoreNote({ params: { id } })).then((n) => {
                setNote(n)
                refreshTasks()
                void qc.invalidateQueries({ queryKey: keys.archive })
              }, errorToast)
          }
        })
      },
      onError: errorToast
    }),
    share: useMutation({
      mutationFn: ({ id, email }: { id: string; email: string }) => api((c) => c.notes.share({ params: { id }, payload: { email } })),
      onSuccess: setNote,
      onError: errorToast
    }),
    unshare: useMutation({
      mutationFn: ({ id, email }: { id: string; email: string }) => api((c) => c.notes.unshare({ params: { id }, payload: { email } })),
      onSuccess: setNote,
      onError: errorToast
    }),
    publicLink: useMutation({
      mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api((c) => c.notes.publicLink({ params: { id }, payload: { enabled } })),
      onSuccess: setNote,
      onError: errorToast
    })
  }
}

export const useViewActions = () => {
  const qc = useQueryClient()
  const setView = (view: SavedView) =>
    qc.setQueryData<ReadonlyArray<SavedView>>(keys.views, (list) => {
      if (!list) return [view]
      return list.some((v) => v.id === view.id) ? list.map((v) => (v.id === view.id ? view : v)) : [...list, view]
    })
  return {
    create: useMutation({
      mutationFn: (input: ViewCreate) => api((c) => c.views.create({ payload: input })),
      onSuccess: setView,
      onError: errorToast
    }),
    update: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: ViewUpdate }) => api((c) => c.views.update({ params: { id }, payload: patch })),
      onSuccess: setView,
      onError: errorToast
    }),
    remove: useMutation({
      mutationFn: (id: string) => api((c) => c.views.remove({ params: { id } })),
      onSuccess: (_r, id) => qc.setQueryData<ReadonlyArray<SavedView>>(keys.views, (list) => list?.filter((v) => v.id !== id)),
      onError: errorToast
    }),
    share: useMutation({
      mutationFn: ({ id, email }: { id: string; email: string }) => api((c) => c.views.share({ params: { id }, payload: { email } })),
      onSuccess: setView,
      onError: errorToast
    }),
    unshare: useMutation({
      mutationFn: ({ id, email }: { id: string; email: string }) => api((c) => c.views.unshare({ params: { id }, payload: { email } })),
      onSuccess: setView,
      onError: errorToast
    }),
    publicLink: useMutation({
      mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => api((c) => c.views.publicLink({ params: { id }, payload: { enabled } })),
      onSuccess: setView,
      onError: errorToast
    })
  }
}

export const useArchiveActions = () => {
  const qc = useQueryClient()
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.histories })
    void qc.invalidateQueries({ queryKey: keys.archive })
    void qc.invalidateQueries({ queryKey: keys.tasks })
    void qc.invalidateQueries({ queryKey: keys.notes })
  }
  const drop = (kind: "tasks" | "notes", id: string) =>
    qc.setQueryData<{ tasks: ReadonlyArray<Task>; notes: ReadonlyArray<Note> }>(keys.archive, (a) =>
      a ? ({ ...a, [kind]: (a[kind] as ReadonlyArray<{ id: string }>).filter((x) => x.id !== id) } as typeof a) : a
    )
  return {
    restoreTask: useMutation({
      mutationFn: (id: string) => api((c) => c.archive.restoreTask({ params: { id } })),
      onMutate: (id) => drop("tasks", id),
      onSuccess: (t) => toast(`Restored · ${t.title}`),
      onError: errorToast,
      onSettled: refresh
    }),
    purgeTask: useMutation({
      mutationFn: (id: string) => api((c) => c.archive.purgeTask({ params: { id } })),
      onMutate: (id) => drop("tasks", id),
      onError: errorToast,
      onSettled: refresh
    }),
    restoreNote: useMutation({
      mutationFn: (id: string) => api((c) => c.archive.restoreNote({ params: { id } })),
      onMutate: (id) => drop("notes", id),
      onSuccess: (n) => toast(`Restored · ${n.title || "Untitled"}`),
      onError: errorToast,
      onSettled: refresh
    }),
    purgeNote: useMutation({
      mutationFn: (id: string) => api((c) => c.archive.purgeNote({ params: { id } })),
      onMutate: (id) => drop("notes", id),
      onError: errorToast,
      onSettled: refresh
    }),
    empty: useMutation({
      mutationFn: () => api((c) => c.archive.empty()),
      onSuccess: () => toast("Archive emptied"),
      onError: errorToast,
      onSettled: refresh
    })
  }
}
