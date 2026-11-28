import type { ReactNode } from "react"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

/** A key combo. Hidden unless keyboard hints are on, except where the keys are the point (`always`). */
export function Keys({ combo, className, keyClassName, always }: { combo: string; className?: string; keyClassName?: string; always?: boolean }) {
  const on = useUi((s) => s.keyHints)
  if (!on && !always) return null
  return (
    <KbdGroup className={className} aria-label={combo.replace(/ /g, " then ")}>
      {combo.split(" ").map((k, i) => (
        <Kbd key={`${k}-${i}`} className={cn(keyClassName)}>
          {k}
        </Kbd>
      ))}
    </KbdGroup>
  )
}

/** A single key shown next to a button or in a sentence, only when keyboard hints are on. */
export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  const on = useUi((s) => s.keyHints)
  return on ? <Kbd className={className}>{children}</Kbd> : null
}
