import { create } from "zustand"
import type { Area, GroupBy } from "@weekboard/domain"

export type AreaFilter = "all" | Area

export type Overlay = null | "capture" | "palette" | "help" | "share-note" | "share-view" | "save-view" | "api-tokens" | "retro-point"

interface UiState {
  selected: string | null
  openTask: string | null
  overlay: Overlay
  filter: string
  groupBy: GroupBy
  hideDone: boolean
  blockersOnly: boolean
  present: boolean
  /** The daily: full screen and read-only, over whatever view is open. */
  daily: boolean
  activeViewId: string | null
  captureSeed: string
  flash: string | null
  vim: boolean
  /** Key hints next to buttons; off by default, the keys still work. */
  keyHints: boolean
  /** Which area the whole app shows. */
  area: AreaFilter
  /** Screen sharing locks the app to work until it is turned off, across reloads. */
  screenShare: boolean
  select: (id: string | null) => void
  open: (id: string | null) => void
  setOverlay: (o: Overlay) => void
  setFilter: (f: string) => void
  setBoard: (p: Partial<Pick<UiState, "groupBy" | "hideDone" | "blockersOnly" | "activeViewId" | "filter">>) => void
  setPresent: (p: boolean) => void
  setDaily: (on: boolean) => void
  capture: (seed?: string) => void
  setFlash: (id: string | null) => void
  setVim: (vim: boolean) => void
  setKeyHints: (on: boolean) => void
  setArea: (area: AreaFilter) => void
  cycleArea: () => void
  setScreenShare: (on: boolean) => void
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem("wb-board") ?? "{}") as Partial<UiState>
  } catch {
    return {}
  }
})()

const persist = (s: Pick<UiState, "groupBy" | "hideDone" | "vim" | "keyHints">) => {
  try {
    localStorage.setItem("wb-board", JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

const savedArea = (() => {
  try {
    return JSON.parse(localStorage.getItem("wb-area") ?? "{}") as Partial<Pick<UiState, "area" | "screenShare">>
  } catch {
    return {}
  }
})()

const persistArea = (s: Pick<UiState, "area" | "screenShare">) => {
  try {
    localStorage.setItem("wb-area", JSON.stringify({ area: s.area, screenShare: s.screenShare }))
  } catch {
    /* storage unavailable */
  }
}

const AREA_ORDER: ReadonlyArray<AreaFilter> = ["all", "work", "personal"]

export const useUi = create<UiState>((set, get) => ({
  selected: null,
  openTask: null,
  overlay: null,
  filter: "",
  groupBy: saved.groupBy ?? "project",
  hideDone: saved.hideDone ?? true,
  blockersOnly: false,
  present: false,
  daily: false,
  activeViewId: null,
  captureSeed: "",
  flash: null,
  vim: saved.vim ?? false,
  keyHints: saved.keyHints === true,
  area: AREA_ORDER.includes(savedArea.area as AreaFilter) ? (savedArea.area as AreaFilter) : "all",
  screenShare: savedArea.screenShare === true,
  select: (id) => set({ selected: id, openTask: get().openTask && id ? id : get().openTask }),
  open: (id) => set({ openTask: id, selected: id ?? get().selected }),
  setOverlay: (overlay) => set({ overlay }),
  setFilter: (filter) => set({ filter }),
  setBoard: (p) => {
    set(p)
    persist({ groupBy: get().groupBy, hideDone: get().hideDone, vim: get().vim, keyHints: get().keyHints })
  },
  setPresent: (present) => set({ present }),
  setDaily: (daily) => set({ daily }),
  capture: (seed = "") => set({ overlay: "capture", captureSeed: seed }),
  setFlash: (flash) => set({ flash }),
  setVim: (vim) => {
    set({ vim })
    persist({ groupBy: get().groupBy, hideDone: get().hideDone, vim, keyHints: get().keyHints })
  },
  setKeyHints: (keyHints) => {
    set({ keyHints })
    persist({ groupBy: get().groupBy, hideDone: get().hideDone, vim: get().vim, keyHints })
  },
  setArea: (area) => {
    if (get().screenShare) return
    set({ area })
    persistArea(get())
  },
  cycleArea: () => get().setArea(AREA_ORDER[(AREA_ORDER.indexOf(get().area) + 1) % AREA_ORDER.length]!),
  setScreenShare: (screenShare) => {
    set({ screenShare })
    persistArea(get())
  }
}))

/** The area actually shown: screen sharing forces work whatever the filter says. */
export const shownArea = (s: Pick<UiState, "area" | "screenShare">): AreaFilter => (s.screenShare ? "work" : s.area)
export const useShownArea = () => useUi(shownArea)
