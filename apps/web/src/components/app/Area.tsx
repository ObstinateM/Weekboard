import { Lock, MonitorUp } from "lucide-react"
import type { Area } from "@weekboard/domain"
import { Button } from "@/components/ui/button"
import { Hint } from "./Keys"
import { type AreaFilter, shownArea, useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

export const AREA_LABEL: Record<Area, string> = { work: "Work", personal: "Personal" }
/** The order areas are offered in: work first, as in the filter. */
export const AREA_CHOICES: ReadonlyArray<Area> = ["work", "personal"]
const FILTER_LABEL: Record<AreaFilter, string> = { all: "All", ...AREA_LABEL }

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

/** A segmented control for an area; `locked` keeps it on its value (screen sharing, a retro), saying why. */
export function AreaToggle<T extends AreaFilter>({
  value,
  options,
  onChange,
  locked,
  label,
  size = "md",
  compact
}: {
  value: T
  options: ReadonlyArray<T>
  onChange: (v: T) => void
  locked?: boolean | string
  label: string
  size?: "sm" | "md"
  /** Dots only on narrow screens (the label stays for screen readers). */
  compact?: boolean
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
            disabled={!!locked && !active}
            onClick={() => onChange(o)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-sm transition-colors",
              size === "sm" ? "h-6 px-2 text-[0.85rem]" : "h-7 px-2.5",
              active ? "bg-card font-bold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              locked && !active && "opacity-40"
            )}
          >
            {o !== "all" && <AreaDot area={o} />}
            <span className={cn(compact && o !== "all" && "sr-only sm:not-sr-only")}>{FILTER_LABEL[o]}</span>
            {locked && active && <Lock className="size-3" aria-label={typeof locked === "string" ? locked : "locked while screen sharing"} />}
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
  return <AreaToggle label="show" value={value} options={FILTERS} onChange={setArea} locked={screenShare} compact />
}

export function ScreenShareButton() {
  const screenShare = useUi((s) => s.screenShare)
  const setScreenShare = useUi((s) => s.setScreenShare)
  if (screenShare) return null
  return (
    <Button variant="outline" size="sm" onClick={() => setScreenShare(true)} className="gap-1.5" title="Show only work until you stop">
      <MonitorUp /> <span className="hidden lg:inline">Screen sharing</span>
      <Hint className="hidden lg:inline-flex">P</Hint>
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
        <strong>Screen sharing</strong> · Only work is shown. Personal tasks and notes are hidden everywhere.
      </span>
      <Button size="xs" variant="secondary" className="ml-auto" onClick={() => setScreenShare(false)}>
        Stop sharing <Hint>P</Hint>
      </Button>
    </div>
  )
}
