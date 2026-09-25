import { useLocation } from "wouter"
import { todayKey } from "@weekboard/domain"
import { useNoteActions } from "@/lib/queries"

export const useNewNote = () => {
  const [, navigate] = useLocation()
  const { create } = useNoteActions()
  return () => {
    const now = new Date()
    const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
    create.mutate({ title: "", date: todayKey(), time, text: "" }, { onSuccess: (n) => navigate(`/notes/${n.id}?focus=title`) })
  }
}
