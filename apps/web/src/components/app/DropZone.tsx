import { type ReactNode, useState } from "react"
import { cn } from "@/lib/utils"

export function DropZone({ onDropTask, className, children, as: Tag = "section", ...rest }: {
  onDropTask: (id: string) => void
  className?: string
  children: ReactNode
  as?: "section" | "div"
} & Omit<React.HTMLAttributes<HTMLElement>, "onDrop">) {
  const [over, setOver] = useState(false)
  return (
    <Tag
      {...rest}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("text/task")) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        if (!over) setOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
      }}
      onDrop={(e) => {
        const id = e.dataTransfer.getData("text/task")
        setOver(false)
        if (id) {
          e.preventDefault()
          onDropTask(id)
        }
      }}
      data-over={over}
      className={cn("transition-[background-color,box-shadow] duration-150 data-[over=true]:bg-primary/5 data-[over=true]:shadow-[inset_0_0_0_1px_var(--primary)]", className)}
    >
      {children}
    </Tag>
  )
}
