import { useLocation } from "wouter"
import { todayKey } from "@weekboard/domain"
import { useNoteActions } from "@/lib/queries"
import { shownArea, useUi } from "@/lib/store"

export const useNewNote = () => {
  const [, navigate] = useLocation()
  const { create } = useNoteActions()
  const shown = useUi(shownArea)
  return () => {
    const now = new Date()
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
    create.mutate({ title: "", area: shown === "all" ? undefined : shown, date: todayKey(), time, text: "" }, { onSuccess: (n) => navigate(`/notes/${n.id}?focus=title`) })
  }
}
