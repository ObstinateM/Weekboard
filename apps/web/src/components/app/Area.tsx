import { Lock, MonitorUp } from "lucide-react"
import type { Area } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { type AreaFilter, shownArea, useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

export const AREA_LABEL: Record<Area, string> = { work: "work", personal: "personal" }

export function AreaDot({ area, className }: { area: Area; className?: string }) {
  return (
    <span
      role="img"
      aria-label={AREA_LABEL[area]}
      title={AREA_LABEL[area]}
      className={cn("inline-block size-2 shrink-0 rounded-full", area === "work" ? "bg-area-work" : "bg-area-personal", className)}
    />
  )
}

/** A segmented control for an area; `locked` keeps it on its value (screen sharing). */
export function AreaToggle<T extends AreaFilter>({
  value,
  options,
  onChange,
  locked,
  label,
  size = "md"
}: {
  value: T
  options: ReadonlyArray<T>
  onChange: (v: T) => void
  locked?: boolean
  label: string
  size?: "sm" | "md"
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5">
      {options.map((o) => {
        const active = o === value
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={locked && !active}
            onClick={() => onChange(o)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-sm transition-colors",
              size === "sm" ? "h-6 px-2 text-[0.85rem]" : "h-7 px-2.5",
              active ? "bg-card font-bold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              locked && !active && "opacity-40"
            )}
          >
            {o !== "all" && <AreaDot area={o} />}
            {o}
            {locked && active && <Lock className="size-3" aria-label="locked while screen sharing" />}
          </button>
        )
      })}
    </div>
  )
}

const FILTERS: ReadonlyArray<AreaFilter> = ["all", "work", "personal"]

export function AreaFilterSwitch() {
  const value = useUi(shownArea)
  const screenShare = useUi((s) => s.screenShare)
  const setArea = useUi((s) => s.setArea)
  return <AreaToggle label="show" value={value} options={FILTERS} onChange={setArea} locked={screenShare} />
}

export function ScreenShareButton() {
  const screenShare = useUi((s) => s.screenShare)
  const setScreenShare = useUi((s) => s.setScreenShare)
  if (screenShare) return null
  return (
    <Button variant="outline" size="sm" onClick={() => setScreenShare(true)} className="gap-1.5" title="show only work until you stop">
      <MonitorUp /> <span className="hidden lg:inline">screen sharing</span>
      <Kbd className="hidden lg:inline-flex">P</Kbd>
    </Button>
  )
}

export function ScreenShareBanner() {
  const screenShare = useUi((s) => s.screenShare)
  const setScreenShare = useUi((s) => s.setScreenShare)
  if (!screenShare) return null
  return (
    <div role="status" className="sticky top-0 z-30 flex h-10 shrink-0 items-center gap-3 bg-area-work px-4 text-background">
      <MonitorUp className="size-4" />
      <span className="min-w-0 truncate">
        <strong>screen sharing</strong> · only work is shown, personal tasks and notes are hidden everywhere
      </span>
      <Button size="xs" variant="secondary" className="ml-auto" onClick={() => setScreenShare(false)}>
        stop sharing <Kbd>P</Kbd>
      </Button>
    </div>
  )
}
