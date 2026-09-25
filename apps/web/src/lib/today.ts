import { useEffect, useState } from "react"
import { todayKey } from "@weekboard/domain"

export const useToday = () => {
  const [today, setToday] = useState(todayKey)
  useEffect(() => {
    const tick = () => setToday((prev) => (prev === todayKey() ? prev : todayKey()))
    const id = window.setInterval(tick, 30_000)
    window.addEventListener("focus", tick)
    return () => {
      window.clearInterval(id)
      window.removeEventListener("focus", tick)
    }
  }, [])
  return today
}
