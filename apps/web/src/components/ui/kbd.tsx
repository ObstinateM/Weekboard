import { cn } from "@/lib/utils"

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "pointer-events-none mx-[0.2em] inline-flex h-5 w-fit min-w-5 shrink-0 items-center justify-center gap-1 rounded-sm whitespace-nowrap border border-border border-b-2 bg-muted px-1 font-sans text-[0.75rem] leading-none font-bold text-muted-foreground select-none",
        "[&_svg:not([class*='size-'])]:size-3",
        "[[data-slot=tooltip-content]_&]:bg-background/20 [[data-slot=tooltip-content]_&]:text-background dark:[[data-slot=tooltip-content]_&]:bg-background/10",
        className
      )}
      {...props}
    />
  )
}

function KbdGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <kbd
      data-slot="kbd-group"
      className={cn("inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap [&>kbd]:mx-0", className)}
      {...props}
    />
  )
}

export { Kbd, KbdGroup }
