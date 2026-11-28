import { useQuery } from "@tanstack/react-query"
import { useParams } from "wouter"
import { relativeDay, shortDay, todayKey } from "@weekboard/domain"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { NoteText } from "@/components/app/NoteText"
import { STATUS_LABEL, StatusGlyph } from "@/components/app/status"
import { api } from "@/lib/api"
import { Board } from "./BoardView"
import { CodeText } from "@/components/app/CodeText"

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col px-4 py-8 sm:px-8">
      <div className="flex-1">{children}</div>
      <footer className="mt-12 text-[0.85rem] text-muted-foreground">
        <span className="font-bold text-primary">›_</span> Shared from weekboard · read-only
      </footer>
    </div>
  )
}

function Gone() {
  return (
    <Frame>
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyTitle>This link is off</EmptyTitle>
          <EmptyDescription>The owner stopped sharing it, or it never existed.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </Frame>
  )
}

export function PublicNoteView() {
  const { token } = useParams<{ token: string }>()
  const { data, isPending, error } = useQuery({ queryKey: ["public-note", token], queryFn: () => api((c) => c.public.note({ params: { token: token! } })), retry: false })
  if (isPending) return <Frame><Skeleton className="h-64" /></Frame>
  if (error || !data) return <Gone />
  const { note, tasks } = data
  const today = todayKey()
  return (
    <Frame>
      <p className="text-muted-foreground">
        {shortDay(note.date)} · {note.time} · {note.ownerName}
      </p>
      <h1 className="mb-6 text-[2rem] leading-tight font-bold">{note.title || "Untitled"}</h1>
      <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_18rem]">
        <NoteText text={note.text} className="text-[1.05rem]" />
        {tasks.length > 0 && (
          <aside>
            <h2 className="label rule mb-2">Actions</h2>
            <ul className="flex flex-col gap-1.5">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-start gap-1.5">
                  <StatusGlyph status={t.status} className="animate-none" />
                  <span>
                    <CodeText text={t.title} />
                    <span className="block text-[0.8rem] text-muted-foreground">
                      {STATUS_LABEL[t.status]} · {relativeDay(t.day, today)}
                      {t.people.length > 0 && ` · ${t.people.join(" ")}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </Frame>
  )
}

export function PublicBoardView() {
  const { token } = useParams<{ token: string }>()
  const { data, isPending, error } = useQuery({ queryKey: ["public-board", token], queryFn: () => api((c) => c.public.board({ params: { token: token! } })), retry: false })
  if (isPending) return <Frame><Skeleton className="h-64" /></Frame>
  if (error || !data) return <Gone />
  return (
    <Frame>
      <p className="text-muted-foreground">
        {shortDay(todayKey())} · {data.view.ownerName}
      </p>
      <h1 className="mb-6 text-[2rem] leading-tight font-bold">{data.view.name}</h1>
      <Board tasks={data.tasks} groupBy={data.view.groupBy} filter="" hideDone={data.view.hideDone} blockersOnly={data.view.blockersOnly} readOnly />
    </Frame>
  )
}
