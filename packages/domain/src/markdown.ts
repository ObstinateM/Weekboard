// The small Markdown a task description uses: paragraphs, headings, bullet and numbered lists, and "- [ ]" steps.
// Inline marks (bold, italics, code, links) are left to the renderer.

export interface ListItem {
  readonly text: string
  /** The source line, so a step can be ticked in place. */
  readonly line: number
  /** null for a plain bullet, true/false for a step. */
  readonly checked: boolean | null
}

export type Block =
  | { readonly kind: "paragraph"; readonly text: string }
  | { readonly kind: "heading"; readonly text: string }
  | { readonly kind: "bullets"; readonly items: ReadonlyArray<ListItem> }
  | { readonly kind: "numbers"; readonly items: ReadonlyArray<ListItem> }

const STEP = /^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/
const BULLET = /^\s*[-*+]\s+(.*)$/
const NUMBER = /^\s*\d+[.)]\s+(.*)$/
const HEADING = /^\s*#{1,6}\s+(.*)$/

export const parseBlocks = (src: string): ReadonlyArray<Block> => {
  const blocks: Array<Block> = []
  let paragraph: Array<string> = []
  let list: { kind: "bullets" | "numbers"; items: Array<ListItem> } | null = null
  const flush = () => {
    // Line breaks inside a paragraph are kept: notes written before markdown rely on them.
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: paragraph.join("\n") })
    if (list) blocks.push(list)
    paragraph = []
    list = null
  }
  const item = (kind: "bullets" | "numbers", it: ListItem) => {
    if (paragraph.length > 0 || list?.kind !== kind) flush()
    list ??= { kind, items: [] }
    list.items.push(it)
  }
  src.split("\n").forEach((raw, line) => {
    let m: RegExpMatchArray | null
    if ((m = raw.match(STEP))) item("bullets", { text: m[2]!, line, checked: m[1] !== " " })
    else if ((m = raw.match(BULLET))) item("bullets", { text: m[1]!, line, checked: null })
    else if ((m = raw.match(NUMBER))) item("numbers", { text: m[1]!, line, checked: null })
    else if ((m = raw.match(HEADING))) {
      flush()
      blocks.push({ kind: "heading", text: m[1]! })
    } else if (!raw.trim()) flush()
    else {
      if (list) flush()
      paragraph.push(raw.trim())
    }
  })
  flush()
  return blocks
}

/** How many "- [ ]" steps a description has, and how many are ticked. */
export const countSteps = (src: string) => {
  let done = 0
  let total = 0
  for (const line of src.split("\n")) {
    const m = line.match(STEP)
    if (m) {
      total++
      if (m[1] !== " ") done++
    }
  }
  return { done, total }
}

/** Ticks or unticks the step on a source line; any other line is left as it is. */
export const toggleStep = (src: string, line: number): string =>
  src
    .split("\n")
    .map((l, i) => (i === line && STEP.test(l) ? l.replace(/\[( |x|X)\]/, (_, c: string) => (c === " " ? "[x]" : "[ ]")) : l))
    .join("\n")

/** The description as one line of plain text, for previews. */
export const plainText = (src: string): string =>
  parseBlocks(src)
    .flatMap((b) => (b.kind === "paragraph" || b.kind === "heading" ? [b.text] : b.items.map((i) => i.text)))
    .map((t) => t.replace(/\n/g, " ").replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"))
    .join(" · ")
