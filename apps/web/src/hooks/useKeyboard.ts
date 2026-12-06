import { useEffect, useRef } from "react"
import { useLocation } from "wouter"
import { addDays, GROUP_BYS, shiftPeriod, TASK_STATUSES } from "@weekboard/domain"
import { useTaskActions } from "@/lib/queries"
import { historyHref, periodFromSearch } from "@/lib/period"
import { firstCard, keepCursor, move, reveal } from "@/lib/spatial"
import { useUi } from "@/lib/store"

const isTyping = (el: EventTarget | null) => {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)
}

const OVERLAYS = ["dropdown-menu-content", "context-menu-content", "popover-content", "alert-dialog-content"]
const menuOpen = () => !!document.querySelector(OVERLAYS.map((slot) => `[data-slot="${slot}"][data-state="open"]`).join(","))

export function useKeyboard({ onNewNote }: { onNewNote: () => void }) {
  const actions = useTaskActions()
  const [location, navigate] = useLocation()
  const pending = useRef<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef({ actions, location, navigate, onNewNote })
  latest.current = { actions, location, navigate, onNewNote }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const { actions, location, navigate, onNewNote } = latest.current
      const ui = useUi.getState()

      if (e.key === "Escape") {
        if (isTyping(e.target)) {
          ;(e.target as HTMLElement).blur()
          return
        }
        if (ui.overlay || ui.openTask || menuOpen()) return
        if (ui.daily) {
          ui.setDaily(false)
          return
        }
        if (ui.present) {
          ui.setPresent(false)
          return
        }
        if (ui.selected) ui.select(null)
        return
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        ui.setOverlay(ui.overlay === "palette" ? null : "palette")
        return
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      if (ui.overlay || menuOpen()) return

      const key = e.key
      // The daily is read-only: the view underneath keeps its keys until it closes.
      if (ui.daily && !["D", "R", ":", "?"].includes(key)) return
      const sel = ui.selected
      const go = (dir: "up" | "down" | "left" | "right") => {
        const next = move(sel, dir)
        if (next) {
          ui.select(next)
          reveal(next)
        }
      }

      if (pending.current === "g") {
        pending.current = null
        if (key === "g") {
          const first = firstCard()
          if (first) {
            ui.select(first)
            reveal(first)
          }
        } else if (key === "t") navigate("/")
        else if (key === "b") navigate("/board")
        else if (key === "n") navigate("/notes")
        else if (key === "a") navigate("/archive")
        else if (key === "h") navigate("/history")
        e.preventDefault()
        return
      }
      const stay = () => sel && keepCursor(sel, ui.select)
      if (pending.current === "d") {
        pending.current = null
        if (key === "d" && sel) {
          stay()
          actions.setStatus(sel, "dropped")
        }
        e.preventDefault()
        return
      }

      const onBoard = location.startsWith("/board")
      switch (key) {
        case "g":
        case "d":
          pending.current = key
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => (pending.current = null), 900)
          break
        case "j":
        case "ArrowDown":
          go("down")
          break
        case "k":
        case "ArrowUp":
          go("up")
          break
        case "h":
        case "ArrowLeft":
          go("left")
          break
        case "l":
        case "ArrowRight":
          go("right")
          break
        case "G": {
          const all = document.querySelectorAll<HTMLElement>("[data-task-card]")
          const last = all[all.length - 1]?.dataset.taskCard
          if (last) {
            ui.select(last)
            reveal(last)
          }
          break
        }
        case "x":
          stay()
          if (sel) actions.toggleDone(sel)
          break
        case "X":
          stay()
          if (sel) actions.setStatus(sel, "done", addDays(actions.today, -1))
          break
        case "s":
          stay()
          if (sel) actions.cycle(sel)
          break
        case "1":
        case "2":
        case "3":
        case "4":
        case "5":
        case "6":
          stay()
          if (sel) actions.setStatus(sel, TASK_STATUSES[Number(key) - 1]!)
          break
        case ">":
          if (sel) {
            stay()
            actions.push(sel, 1)
          }
          break
        case "<":
          if (sel) {
            stay()
            actions.push(sel, -1)
          }
          break
        case "t":
          if (sel) {
            stay()
            actions.setDay(sel, actions.today)
          }
          break
        case "Enter":
        case "o":
          if (sel) ui.open(sel)
          else {
            const first = firstCard()
            if (first) ui.select(first)
          }
          break
        case "Backspace":
        case "Delete":
          if (sel) {
            stay()
            actions.archive(sel)
          }
          break
        case "c":
          ui.capture()
          break
        case "a":
          ui.cycleArea()
          break
        case "A": {
          const t = sel ? actions.find(sel) : undefined
          if (t) {
            stay()
            actions.setArea(t.id, t.area === "work" ? "personal" : "work")
          }
          break
        }
        case "P":
          ui.setScreenShare(!ui.screenShare)
          break
        case "D":
          ui.setDaily(!ui.daily)
          break
        case "R":
          ui.setOverlay("retro-point")
          break
        case "C": {
          const t = sel ? actions.find(sel) : undefined
          ui.capture(t?.day ? `^${t.day} ` : "")
          break
        }
        case "n":
          onNewNote()
          break
        case "/": {
          const input = document.getElementById("filter") as HTMLInputElement | null
          input?.focus()
          input?.select()
          break
        }
        case ":":
          ui.setOverlay("palette")
          break
        case "?":
          ui.setOverlay("help")
          break
        case "v":
          if (onBoard) {
            const i = GROUP_BYS.indexOf(ui.groupBy)
            ui.setBoard({ groupBy: GROUP_BYS[(i + 1) % GROUP_BYS.length]!, activeViewId: null })
          }
          break
        case "H":
          if (onBoard) ui.setBoard({ hideDone: !ui.hideDone })
          break
        case "p":
          if (onBoard) ui.setPresent(!ui.present)
          break
        case "[":
        case "]":
          if (!location.startsWith("/history")) return
          navigate(historyHref(shiftPeriod(periodFromSearch(window.location.search, actions.today), key === "]" ? 1 : -1)))
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [])
}
