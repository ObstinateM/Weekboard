import { useEffect, useImperativeHandle, useRef, type Ref } from "react"
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands"
import { Compartment, EditorState } from "@codemirror/state"
import { drawSelection, EditorView, keymap, placeholder as placeholderText } from "@codemirror/view"
import { getCM, Vim, vim } from "@replit/codemirror-vim"
import { useUi } from "@/lib/store"
import { cn } from "@/lib/utils"

export interface VimEditorHandle {
  focus: () => void
}

interface VimState {
  insertMode: boolean
  visualMode: boolean
  status?: string
}

const vimState = (view: EditorView) => getCM(view)?.state.vim as VimState | undefined

// `dd` on the last line takes the newline before it ("\nlast"), so a later `p` would add a blank line: store "last\n" like vim.
const registers = Vim.getRegisterController()
const pushText = registers.pushText.bind(registers)
registers.pushText = (name, operator, text, linewise, blockwise) =>
  pushText(name, operator, linewise && text.startsWith("\n") && !text.endsWith("\n") ? text.slice(1) : text, linewise, blockwise)

// Touch keyboards have no escape key, so vim stays off where the pointer is coarse even when the option is on.
const finePointer = () => typeof window === "undefined" || window.matchMedia("(pointer: fine)").matches
const vimKeys = (on: boolean) => (on && finePointer() ? vim({ status: true }) : [])

const theme = EditorView.theme({
  "&": { color: "inherit", backgroundColor: "transparent", fontSize: "inherit" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "inherit", overflow: "auto" },
  ".cm-content": { padding: "0", caretColor: "var(--primary)" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--muted-foreground)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--primary)", borderLeftWidth: "2px" },
  ".cm-fat-cursor": { background: "var(--primary) !important", color: "var(--primary-foreground) !important" },
  "&:not(.cm-focused) .cm-fat-cursor": { background: "none !important", outline: "1px solid var(--primary)", color: "inherit !important" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "color-mix(in oklab, var(--primary) 24%, transparent) !important"
  },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklab, var(--st-waiting) 30%, transparent)" },
  ".cm-panels": { backgroundColor: "transparent", color: "var(--muted-foreground)" },
  ".cm-panels-bottom": { borderTop: "1px solid var(--border)" },
  ".cm-vim-panel": { padding: "0.15rem 0", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "0.75rem" },
  ".cm-vim-panel input": { color: "var(--foreground)", fontFamily: "inherit" }
})

/** A plain-text field, with the full vim keymap when the vim option is on: modes, counts, operators, text objects, registers, `/` search and `:` commands. */
export function VimEditor({
  value,
  onChange,
  onBlur,
  placeholder,
  label,
  id,
  className,
  ref
}: {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  placeholder?: string
  label: string
  id?: string
  className?: string
  ref?: Ref<VimEditorHandle>
}) {
  const host = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const vimOn = useUi((s) => s.vim)
  const keys = useRef(new Compartment())
  const latest = useRef({ onChange, onBlur })
  latest.current = { onChange, onBlur }

  useImperativeHandle(ref, () => ({ focus: () => viewRef.current?.focus() }), [])

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          keys.current.of(vimKeys(vimOn)),
          history(),
          drawSelection(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          placeholder ? placeholderText(placeholder) : [],
          EditorView.contentAttributes.of({ "aria-label": label, "aria-multiline": "true", role: "textbox", spellcheck: "false", ...(id ? { id } : {}) }),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) latest.current.onChange(u.state.doc.toString())
            if (u.focusChanged && !u.view.hasFocus) latest.current.onBlur?.()
          }),
          EditorView.domEventHandlers({
            // An empty field has nothing to move around in: start typing straight away.
            focus: (_, view) => {
              if (view.state.doc.length === 0 && vimState(view)?.insertMode === false) Vim.handleKey(getCM(view)!, "i", "user")
            }
          })
        ]
      })
    })
    viewRef.current = view

    // Escape leaves insert/visual mode or cancels a pending command before the sheet or the global
    // shortcuts see it; a second escape from plain normal mode falls through and closes or blurs as before.
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !(e.target instanceof HTMLElement) || !view.dom.contains(e.target)) return
      const state = vimState(view)
      if (!state) return
      if (e.target !== view.contentDOM) {
        // the `:` / `/` prompt closes on blur
        e.target.blur()
        view.focus()
      } else if (state.insertMode || state.visualMode || state.status) {
        Vim.handleKey(getCM(view)!, "<Esc>", "user")
      } else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener("keydown", onEscape, true)
    return () => {
      window.removeEventListener("keydown", onEscape, true)
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: keys.current.reconfigure(vimKeys(vimOn)) })
  }, [vimOn])

  useEffect(() => {
    const view = viewRef.current
    if (view && value !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
    }
  }, [value])

  return <div ref={host} data-slot="vim-editor" className={cn("cursor-text", className)} />
}
