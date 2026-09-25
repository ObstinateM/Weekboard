import { type RefObject, useEffect, useState } from "react"
import { isClosed, type Task } from "@weekboard/domain"

interface Path {
  key: string
  d: string
  open: boolean
}

export function DepArrows({ container, tasks, deps }: { container: RefObject<HTMLElement | null>; tasks: ReadonlyArray<Task>; deps: string }) {
  const [paths, setPaths] = useState<Array<Path>>([])
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = container.current
    if (!el) return
    const compute = () => {
      const base = el.getBoundingClientRect()
      const out: Array<Path> = []
      for (const t of tasks) {
        for (const depId of t.deps) {
          const a = el.querySelector<HTMLElement>(`[data-task-card="${depId}"]`)
          const b = el.querySelector<HTMLElement>(`[data-task-card="${t.id}"]`)
          if (!a || !b) continue
          const ra = a.getBoundingClientRect()
          const rb = b.getBoundingClientRect()
          const A = { l: ra.left - base.left, r: ra.right - base.left, y: ra.top - base.top + ra.height / 2, cx: ra.left - base.left + ra.width / 2 }
          const B = { l: rb.left - base.left, r: rb.right - base.left, y: rb.top - base.top + rb.height / 2, cx: rb.left - base.left + rb.width / 2 }
          let d: string
          if (B.cx > A.cx + 30) {
            const c = Math.max(30, (B.l - A.r) / 2)
            d = `M${A.r},${A.y} C${A.r + c},${A.y} ${B.l - c},${B.y} ${B.l - 3},${B.y}`
          } else if (B.cx < A.cx - 30) {
            const c = Math.max(30, (A.l - B.r) / 2)
            d = `M${A.l},${A.y} C${A.l - c},${A.y} ${B.r + c},${B.y} ${B.r + 3},${B.y}`
          } else {
            const bulge = Math.max(A.r, B.r) + 28
            d = `M${A.r},${A.y} C${bulge},${A.y} ${bulge},${B.y} ${B.r + 3},${B.y}`
          }
          const dep = tasks.find((x) => x.id === depId)
          out.push({ key: `${depId}-${t.id}`, d, open: !!dep && !isClosed(dep.status) })
        }
      }
      setPaths(out)
      setSize({ w: el.scrollWidth, h: el.scrollHeight })
    }
    const frame = requestAnimationFrame(compute)
    const ro = new ResizeObserver(compute)
    ro.observe(el)
    window.addEventListener("resize", compute)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      window.removeEventListener("resize", compute)
    }
  }, [container, tasks, deps])

  return (
    <svg className="pointer-events-none absolute top-0 left-0 z-10 overflow-visible" width={size.w} height={size.h} aria-hidden>
      <defs>
        <marker id="ah-open" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" style={{ fill: "var(--st-blocked)" }} />
        </marker>
        <marker id="ah-done" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" style={{ fill: "var(--muted-foreground)" }} />
        </marker>
      </defs>
      {paths.map((p) => (
        <path
          key={p.key}
          d={p.d}
          fill="none"
          strokeWidth={1.5}
          strokeDasharray={p.open ? "5 4" : undefined}
          style={{ stroke: p.open ? "var(--st-blocked)" : "var(--muted-foreground)", opacity: p.open ? 0.85 : 0.5 }}
          markerEnd={`url(#${p.open ? "ah-open" : "ah-done"})`}
          className="animate-in fade-in duration-300"
        />
      ))}
    </svg>
  )
}
