import { create } from "zustand"
import type { GroupBy } from "@weekboard/domain"

export type Overlay = null | "capture" | "palette" | "help" | "share-note" | "share-view" | "save-view" | "api-tokens"

interface UiState {
  selected: string | null
  openTask: string | null
  overlay: Overlay
  filter: string
  groupBy: GroupBy
  hideDone: boolean
  blockersOnly: boolean
  present: boolean
  activeViewId: string | null
  captureSeed: string
  flash: string | null
  vim: boolean
  select: (id: string | null) => void
  open: (id: string | null) => void
  setOverlay: (o: Overlay) => void
  setFilter: (f: string) => void
  setBoard: (p: Partial<Pick<UiState, "groupBy" | "hideDone" | "blockersOnly" | "activeViewId" | "filter">>) => void
  setPresent: (p: boolean) => void
  capture: (seed?: string) => void
  setFlash: (id: string | null) => void
  setVim: (vim: boolean) => void
}

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem("wb-board") ?? "{}") as Partial<UiState>
  } catch {
    return {}
  }
})()

const persist = (s: Pick<UiState, "groupBy" | "hideDone" | "vim">) => {
  try {
    localStorage.setItem("wb-board", JSON.stringify(s))
  } catch {
    /* storage unavailable */
  }
}

export const useUi = create<UiState>((set, get) => ({
  selected: null,
  openTask: null,
  overlay: null,
  filter: "",
  groupBy: saved.groupBy ?? "project",
  hideDone: saved.hideDone ?? true,
  blockersOnly: false,
  present: false,
  activeViewId: null,
  captureSeed: "",
  flash: null,
  vim: saved.vim ?? false,
  select: (id) => set({ selected: id, openTask: get().openTask && id ? id : get().openTask }),
  open: (id) => set({ openTask: id, selected: id ?? get().selected }),
  setOverlay: (overlay) => set({ overlay }),
  setFilter: (filter) => set({ filter }),
  setBoard: (p) => {
    set(p)
    persist({ groupBy: get().groupBy, hideDone: get().hideDone, vim: get().vim })
  },
  setPresent: (present) => set({ present }),
  capture: (seed = "") => set({ overlay: "capture", captureSeed: seed }),
  setFlash: (flash) => set({ flash }),
  setVim: (vim) => {
    set({ vim })
    persist({ groupBy: get().groupBy, hideDone: get().hideDone, vim })
  }
}))
