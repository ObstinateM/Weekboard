import { Fragment } from "react"

const SPAN = /(`[^`]+`)/

export function CodeText({ text }: { text: string }) {
  return (
    <>
      {text.split(SPAN).map((part, i) =>
        part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
          <code key={i} className="code">
            {part.slice(1, -1)}
          </code>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  )
}
