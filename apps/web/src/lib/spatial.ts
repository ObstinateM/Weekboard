export type Direction = "up" | "down" | "left" | "right"

const cards = () => Array.from(document.querySelectorAll<HTMLElement>("[data-task-card]")).filter((el) => el.offsetParent !== null)

const center = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

export const firstCard = () => cards()[0]?.dataset.taskCard ?? null

export const move = (from: string | null, dir: Direction): string | null => {
  const all = cards()
  if (all.length === 0) return null
  const current = from ? all.find((el) => el.dataset.taskCard === from) : undefined
  if (!current) return all[0]?.dataset.taskCard ?? null
  const cr = current.getBoundingClientRect()
  const cc = center(cr)
  let best: { el: HTMLElement; score: number } | null = null
  for (const el of all) {
    if (el === current) continue
    const r = el.getBoundingClientRect()
    const c = center(r)
    const overlapX = Math.min(r.right, cr.right) - Math.max(r.left, cr.left) > Math.min(r.width, cr.width) * 0.4
    let score = Number.POSITIVE_INFINITY
    if (dir === "down" && overlapX && c.y > cc.y + 1) score = c.y - cc.y
    if (dir === "up" && overlapX && c.y < cc.y - 1) score = cc.y - c.y
    if (dir === "right" && r.left >= cr.right - 4) score = (r.left - cr.right) + Math.abs(c.y - cc.y) * 2
    if (dir === "left" && r.right <= cr.left + 4) score = (cr.left - r.right) + Math.abs(c.y - cc.y) * 2
    if (score < (best?.score ?? Number.POSITIVE_INFINITY)) best = { el, score }
  }
  return best?.el.dataset.taskCard ?? from
}

export const reveal = (id: string | null) => {
  if (!id) return
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-task-card="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" })
  })
}

const columnOf = (id: string) => document.querySelector<HTMLElement>(`[data-task-card="${id}"]`)?.closest<HTMLElement>("[data-col]") ?? null

export const keepCursor = (id: string, select: (id: string | null) => void) => {
  const column = columnOf(id)
  if (!column) return
  const siblings = Array.from(column.querySelectorAll<HTMLElement>("[data-task-card]")).map((el) => el.dataset.taskCard!)
  const i = siblings.indexOf(id)
  const neighbour = siblings[i + 1] ?? siblings[i - 1] ?? null
  const check = (tries: number) => {
    requestAnimationFrame(() => {
      const now = columnOf(id)
      if (now === column) {
        if (tries > 0) setTimeout(() => check(tries - 1), 60)
        return
      }
      if (neighbour && document.querySelector(`[data-task-card="${neighbour}"]`)) {
        select(neighbour)
        reveal(neighbour)
      }
    })
  }
  check(8)
}
