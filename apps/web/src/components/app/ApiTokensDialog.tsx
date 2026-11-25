import { Check, Copy, KeyRound, Trash2 } from "lucide-react"
import { useState } from "react"
import { type ApiToken, relativeDay, toDayKey } from "@weekboard/domain"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { useApiTokens, useTokenActions } from "@/lib/queries"
import { useUi } from "@/lib/store"
import { useToday } from "@/lib/today"

const mcpUrl = () => `${window.location.origin}/mcp`

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard blocked; the value stays selectable */
    }
  }
  return (
    <InputGroup>
      <InputGroupInput readOnly value={value} onFocus={(e) => e.currentTarget.select()} aria-label={label} className="font-mono text-[0.85rem]" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" onClick={() => void copy()} aria-label={`copy ${label}`}>
          {copied ? <Check className="text-primary" /> : <Copy />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

function TokenRow({ token, today, onRevoke }: { token: ApiToken; today: string; onRevoke: () => void }) {
  const used = token.lastUsedAt ? `used ${relativeDay(toDayKey(new Date(token.lastUsedAt)), today)}` : "never used"
  return (
    <div className="flex items-center gap-2.5 border-b border-border/60 py-2 last:border-none">
      <KeyRound className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate">{token.name}</div>
        <div className="truncate text-[0.8rem] text-muted-foreground">
          wbt_…{token.hint} · created {relativeDay(toDayKey(new Date(token.createdAt)), today)} · {used}
        </div>
      </div>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="size-11 text-muted-foreground hover:text-destructive sm:size-8" aria-label={`revoke ${token.name}`}>
            <Trash2 />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>revoke “{token.name}”?</AlertDialogTitle>
            <AlertDialogDescription>anything using it stops working at once. you can create a new token any time.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>keep it</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={onRevoke}>
              revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// Personal access tokens for agents and scripts: the API as a bearer, and the MCP server at /mcp.
export function ApiTokensDialog() {
  const overlay = useUi((s) => s.overlay)
  const setOverlay = useUi((s) => s.setOverlay)
  const open = overlay === "api-tokens"
  const today = useToday()
  const { data: tokens = [], isPending } = useApiTokens(open)
  const { create, revoke } = useTokenActions()
  const [name, setName] = useState("")
  const [secret, setSecret] = useState<string | null>(null)

  const onOpenChange = (o: boolean) => {
    if (o) return
    setOverlay(null)
    setSecret(null)
    setName("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-[1.25rem]">api tokens</DialogTitle>
          <DialogDescription>let an agent or a script use weekboard as you: the api with a bearer token, or the mcp server.</DialogDescription>
        </DialogHeader>

        {secret ? (
          <div className="flex animate-rise flex-col gap-2">
            <p className="text-[0.9rem]">copy it now. it will not be shown again.</p>
            <CopyField value={secret} label="token" />
            <p className="mt-1 text-[0.85rem] text-muted-foreground">mcp server, with the header “Authorization: Bearer” and this token:</p>
            <CopyField value={mcpUrl()} label="mcp url" />
            <Button variant="secondary" className="mt-1 self-end" onClick={() => setSecret(null)}>
              done
            </Button>
          </div>
        ) : (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              create.mutate(name.trim(), {
                onSuccess: (created) => {
                  setSecret(created.secret)
                  setName("")
                }
              })
            }}
          >
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="what is it for? e.g. hermes" aria-label="token name" maxLength={60} className="h-11 sm:h-9" />
            <Button type="submit" disabled={!name.trim() || create.isPending} className="h-11 sm:h-9">
              create
            </Button>
          </form>
        )}

        <Separator />

        <div className="flex max-h-[40vh] flex-col overflow-y-auto scrollbar-thin">
          {isPending ? (
            <Skeleton className="h-11" />
          ) : tokens.length === 0 ? (
            <p className="py-2 text-[0.9rem] text-muted-foreground">no tokens yet. name one above to create it.</p>
          ) : (
            tokens.map((t) => <TokenRow key={t.id} token={t} today={today} onRevoke={() => revoke.mutate(t.id)} />)
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
