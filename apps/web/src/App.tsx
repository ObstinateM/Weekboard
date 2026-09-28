import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { Redirect, Route, Switch } from "wouter"
import { AppShell } from "@/components/app/AppShell"
import { Spinner } from "@/components/ui/spinner"
import { setUnauthorizedHandler } from "@/lib/api"
import { useMe, useRollover } from "@/lib/queries"
import { useToday } from "@/lib/today"
import { ArchiveView } from "@/views/ArchiveView"
import { BoardView, SharedBoardView } from "@/views/BoardView"
import { HistoryView } from "@/views/HistoryView"
import { LoginView } from "@/views/LoginView"
import { NotesView } from "@/views/NotesView"
import { PublicBoardView, PublicNoteView } from "@/views/PublicViews"
import { TodayView } from "@/views/TodayView"

export function App() {
  return (
    <Switch>
      <Route path="/s/n/:token" component={PublicNoteView} />
      <Route path="/s/v/:token" component={PublicBoardView} />
      <Route>
        <Authenticated />
      </Route>
    </Switch>
  )
}

function Authenticated() {
  const [signedOut, setSignedOut] = useState(false)
  const qc = useQueryClient()
  const { data: me, isPending, error } = useMe()
  const today = useToday()
  const rollover = useRollover()
  const rolled = useRef<string | null>(null)

  useEffect(() => setUnauthorizedHandler(() => setSignedOut(true)), [])
  useEffect(() => {
    if (me?.carryMode === "auto" && rolled.current !== today) {
      rolled.current = today
      rollover.mutate(today)
    }
  }, [me?.carryMode, today, rollover])

  if (signedOut || error) {
    return (
      <LoginView
        onSignedIn={() => {
          void qc.resetQueries()
          setSignedOut(false)
        }}
      />
    )
  }
  if (isPending || !me) {
    return (
      <div className="grid h-full place-items-center text-muted-foreground">
        <Spinner />
      </div>
    )
  }
  return (
    <AppShell>
      <Switch>
        <Route path="/" component={TodayView} />
        <Route path="/board" component={BoardView} />
        <Route path="/board/shared/:id" component={SharedBoardView} />
        <Route path="/history" component={HistoryView} />
        <Route path="/notes" component={NotesView} />
        <Route path="/notes/:id" component={NotesView} />
        <Route path="/archive" component={ArchiveView} />
        <Route>
          <Redirect to="/" />
        </Route>
      </Switch>
    </AppShell>
  )
}
