import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

export function Keys({ combo, className, keyClassName }: { combo: string; className?: string; keyClassName?: string }) {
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
