import { Fragment, type ReactNode } from "react"
import { type Block, parseBlocks } from "@weekboard/domain"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s)]+)/
const SAFE_URL = /^(https?:|mailto:)/i

function Inline({ text, links }: { text: string; links: boolean }) {
  return (
    <>
      {text.split(INLINE).map((part, i) => {
        if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) return <code key={i} className="code">{part.slice(1, -1)}</code>
        if (part.length > 4 && (part.startsWith("**") || part.startsWith("__")) && part.endsWith(part.slice(0, 2))) {
          return <strong key={i} className="font-bold text-foreground">{part.slice(2, -2)}</strong>
        }
        if (part.length > 2 && (part.startsWith("*") || part.startsWith("_")) && part.endsWith(part[0]!)) return <em key={i}>{part.slice(1, -1)}</em>
        const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
        const href = link ? link[2]! : /^https?:\/\//.test(part) ? part : null
        if (href) {
          const label = link ? link[1]! : part.replace(/^https?:\/\//, "")
          if (!links || !SAFE_URL.test(href)) return <span key={i} className="text-primary">{label}</span>
          return (
            <a key={i} href={href} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="text-primary underline underline-offset-2">
              {label}
            </a>
          )
        }
        return <Fragment key={i}>{part}</Fragment>
      })}
    </>
  )
}

function render(block: Block, i: number, opts: { compact: boolean; onToggle?: (line: number) => void }): ReactNode {
  const links = !opts.compact
  switch (block.kind) {
    case "heading":
      return opts.compact ? (
        <p key={i} className="font-bold"><Inline text={block.text} links={false} /></p>
      ) : (
        <h3 key={i} className="mt-1 text-[1.1rem] font-bold text-foreground"><Inline text={block.text} links /></h3>
      )
    case "paragraph":
      return <p key={i} className="whitespace-pre-line"><Inline text={block.text} links={links} /></p>
    case "numbers":
      return (
        <ol key={i} className={cn("list-decimal", opts.compact ? "pl-5" : "flex flex-col gap-0.5 pl-6")}>
          {block.items.map((it) => <li key={it.line}><Inline text={it.text} links={links} /></li>)}
        </ol>
      )
    case "bullets":
      return (
        <ul key={i} className={cn(!opts.compact && "flex flex-col gap-0.5")}>
          {block.items.map((it) => {
            if (it.checked === null) {
              return (
                <li key={it.line} className="relative pl-4">
                  <span aria-hidden className="absolute left-0.5 text-muted-foreground">•</span>
                  <Inline text={it.text} links={links} />
                </li>
              )
            }
            if (!opts.onToggle) {
              return (
                <li key={it.line} className={cn("flex items-baseline gap-1.5", it.checked && "text-muted-foreground line-through")}>
                  <span aria-hidden className="shrink-0">{it.checked ? "☑" : "☐"}</span>
                  <span><Inline text={it.text} links={links} /></span>
                </li>
              )
            }
            const toggle = opts.onToggle
            return (
              <li key={it.line}>
                <label onClick={(e) => e.stopPropagation()} className="-mx-1.5 flex cursor-pointer items-start gap-2.5 rounded-md px-1.5 py-1 transition-colors hover:bg-accent/60">
                  <Checkbox checked={it.checked} onCheckedChange={() => toggle(it.line)} className="mt-[0.2em]" aria-label={it.text} />
                  <span className={cn("transition-colors", it.checked && "text-muted-foreground line-through")}>
                    <Inline text={it.text} links />
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )
  }
}

/** A task description. `compact` is the excerpt on cards: no headings, no links, no ticking. `onToggle` makes steps tickable. */
export function Markdown({ src, compact = false, onToggle, className }: { src: string; compact?: boolean; onToggle?: (line: number) => void; className?: string }) {
  return <div className={cn("flex flex-col", compact ? "" : "gap-2.5", className)}>{parseBlocks(src).map((b, i) => render(b, i, { compact, onToggle }))}</div>
}
