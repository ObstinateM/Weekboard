import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { KbdGroup } from "@/components/ui/kbd"
import { Keys } from "./Keys"
import { useUi } from "@/lib/store"

const SECTIONS: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, ReadonlyArray<string>]>]> = [
  [
    "Move around",
    [
      ["Up / down", ["k", "j"]],
      ["Left / right", ["h", "l"]],
      ["First / last", ["g g", "G"]],
      ["Today · board · meeting notes", ["g t", "g b", "g n"]],
      ["History · archive", ["g h", "g a"]],
      ["Previous / next period in history", ["[", "]"]],
      ["Filter", ["/"]],
      ["Show all · work · personal", ["a"]],
      ["Screen sharing: only work, locked", ["P"]],
      ["Command palette", [":", "⌘k"]]
    ]
  ],
  [
    "Selected task",
    [
      ["Details", ["↵", "o"]],
      ["Done / undo", ["x"]],
      ["Done yesterday", ["X"]],
      ["Cycle status", ["s"]],
      ["Set status", ["1", "…", "6"]],
      ["Next day / previous day", [">", "<"]],
      ["Work ↔ personal", ["A"]],
      ["Plan for today", ["t"]],
      ["Drop", ["d d"]],
      ["Archive (you can undo it)", ["⌫"]]
    ]
  ],
  [
    "Create",
    [
      ["New task", ["c"]],
      ["New task on the selected day", ["C"]],
      ["New meeting note", ["n"]],
      ["Daily, full screen", ["D"]],
      ["Note for the retro", ["R"]]
    ]
  ],
  [
    "Note text, with vim keys on (account menu)",
    [
      ["Insert · visual · line", ["i", "v", "V"]],
      ["Operators, counts, text objects", ["d 5 j", "c i w"]],
      ["System clipboard", ["\" + y", "\" + p"]],
      ["Normal mode, then leave", ["esc", "esc"]]
    ]
  ],
  [
    "Board",
    [
      ["Cycle grouping", ["v"]],
      ["Hide done", ["H"]],
      ["Present", ["p"]],
      ["Close anything", ["esc"]]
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
          <DialogTitle className="text-[1.3rem]">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="sr-only">Every key and what it does</DialogDescription>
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
