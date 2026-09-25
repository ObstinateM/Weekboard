import { Fragment } from "react"
import { cn } from "@/lib/utils"

const TOKEN = /(#[\p{L}\p{N}_\-/.]+|@[\p{L}\p{N}_\-.]+|\^\S+)/gu

export function Tokens({ text }: { text: string }) {
  return (
    <>
      {text.split(TOKEN).map((part, i) => {
        if (part.startsWith("#") && part.length > 1) return <span key={i} className="text-primary">{part}</span>
        if (part.startsWith("@") && part.length > 1) return <span key={i} className="text-foreground/75">{part}</span>
        if (part.startsWith("^") && part.length > 1) return <span key={i} className="text-st-waiting">{part}</span>
        return <Fragment key={i}>{part}</Fragment>
      })}
    </>
  )
}

export function NoteText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn("leading-relaxed", className)}>
      {text.split("\n").map((line, i) => {
        const decision = line.match(/^\s*!\s+(.+)/)
        const action = line.match(/^\s*>\s+(.+)/)
        if (decision) {
          return (
            <p key={i} className="my-0.5 border-l-2 border-primary pl-2">
              <Tokens text={decision[1]!} />
            </p>
          )
        }
        if (action) {
          return (
            <p key={i} className="my-0.5 pl-2">
              <span className="font-bold text-st-doing">›</span> <Tokens text={action[1]!} />
            </p>
          )
        }
        return (
          <p key={i} className="min-h-[1.4em] whitespace-pre-wrap">
            <Tokens text={line} />
          </p>
        )
      })}
    </div>
  )
}
