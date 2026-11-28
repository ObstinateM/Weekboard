import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { KbdGroup } from "@/components/ui/kbd"
import { Keys } from "./Keys"
import { useUi } from "@/lib/store"

const SECTIONS: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, ReadonlyArray<string>]>]> = [
  [
    "move",
    [
      ["up / down", ["k", "j"]],
      ["left / right", ["h", "l"]],
      ["first / last", ["g g", "G"]],
      ["today · board · notes", ["g t", "g b", "g n"]],
      ["history · archive", ["g h", "g a"]],
      ["previous / next period in history", ["[", "]"]],
      ["filter", ["/"]],
      ["show all · work · personal", ["a"]],
      ["screen sharing: only work, locked", ["P"]],
      ["command palette", [":", "⌘k"]]
    ]
  ],
  [
    "selected task",
    [
      ["details", ["↵", "o"]],
      ["done / undo", ["x"]],
      ["done yesterday", ["X"]],
      ["cycle status", ["s"]],
      ["set status", ["1", "…", "6"]],
      ["next day / previous day", [">", "<"]],
      ["work ↔ personal", ["A"]],
      ["plan for today", ["t"]],
      ["drop", ["d d"]],
      ["archive (undo in the toast)", ["⌫"]]
    ]
  ],
  [
    "create",
    [
      ["new task", ["c"]],
      ["new task on selected day", ["C"]],
      ["new meeting note", ["n"]]
    ]
  ],
  [
    "note text, with vim keys on (account menu)",
    [
      ["insert · visual · line", ["i", "v", "V"]],
      ["operators, counts, text objects", ["d 5 j", "c i w"]],
      ["system clipboard", ["\" + y", "\" + p"]],
      ["normal mode, then leave", ["esc", "esc"]]
    ]
  ],
  [
    "board",
    [
      ["cycle grouping", ["v"]],
      ["hide done", ["H"]],
      ["present", ["p"]],
      ["close anything", ["esc"]]
    ]
  ]
]

export function HelpDialog() {
  const overlay = useUi((s) => s.overlay)
  const setOverlay = useUi((s) => s.setOverlay)
  return (
    <Dialog open={overlay === "help"} onOpenChange={(o) => !o && setOverlay(null)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-[1.3rem]">keys</DialogTitle>
          <DialogDescription className="sr-only">keyboard shortcuts</DialogDescription>
        </DialogHeader>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {SECTIONS.map(([title, rows]) => (
            <section key={title}>
              <h3 className="label rule mb-1.5">{title}</h3>
              <dl className="flex flex-col">
                {rows.map(([label, ks]) => (
                  <div key={label} className="flex items-center justify-between gap-3 border-b border-border/60 py-1.5 last:border-none">
                    <dt>{label}</dt>
                    <dd className="shrink-0">
                      <KbdGroup className="gap-2">
                        {ks.map((k) => (k === "…" ? <span key={k} className="-mx-1 text-muted-foreground">…</span> : <Keys key={k} combo={k} />))}
                      </KbdGroup>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
