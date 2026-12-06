import { useLocation } from "wouter"
import { type NoteKind, todayKey } from "@weekboard/domain"
import { useNoteActions } from "@/lib/queries"
import { shownArea, useUi } from "@/lib/store"

// A retro is always work: opening one while the app shows personal switches it to work, or the note would hide.
export const useNewNote = (kind: NoteKind = "meeting") => {
  const [, navigate] = useLocation()
  const { create } = useNoteActions()
  const shown = useUi(shownArea)
  const setArea = useUi((s) => s.setArea)
  return () => {
    const now = new Date()
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
    const retro = kind === "retro"
    const area = retro ? "work" : shown === "all" ? undefined : shown
    create.mutate(
      { title: retro ? "Retro" : "", area, kind, date: todayKey(), time, text: "" },
      {
        onSuccess: (n) => {
          if (retro && shown === "personal") setArea("work")
          navigate(`/notes/${n.id}?focus=title`)
        }
      }
    )
  }
}
