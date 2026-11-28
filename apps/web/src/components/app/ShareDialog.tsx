import { Check, Copy, X } from "lucide-react"
import { type ReactNode, useState } from "react"
import type { Share } from "@weekboard/domain"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { useMe } from "@/lib/queries"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  kind: "note" | "view"
  shares: ReadonlyArray<Share>
  publicUrl: string | null
  onShare: (email: string) => Promise<unknown>
  onUnshare: (email: string) => void
  onPublic: (enabled: boolean) => void
  /** Shown above the people list, e.g. when a board would show personal tasks. */
  warning?: ReactNode
}

const initials = (s: string) =>
  s
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("")

export function ShareDialog({ open, onOpenChange, title, kind, shares, publicUrl, onShare, onUnshare, onPublic, warning }: Props) {
  const { data: me } = useMe()
  const [email, setEmail] = useState("")
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    if (!publicUrl) return
    try {
      await navigator.clipboard.writeText(publicUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      /* clipboard blocked; the url stays selectable */
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate text-[1.25rem]">Share “{title}”</DialogTitle>
          <DialogDescription>
            {kind === "note" ? "People you add can read this note, its decisions and its actions." : "People you add see this board live, filtered the way you saved it."}
          </DialogDescription>
        </DialogHeader>
        {warning && (
          <p role="alert" className="rounded-md border border-st-waiting/50 bg-st-waiting/5 px-3 py-2 text-[0.9rem] text-st-waiting">
            {warning}
          </p>
        )}

        <div className="flex flex-col">
          {me && (
            <Row name={me.name} email={me.email}>
              <span className="text-[0.85rem] text-muted-foreground">Owner</span>
            </Row>
          )}
          {shares.map((s) => (
            <Row key={s.email} name={s.name ?? s.email.split("@")[0]!} email={s.email}>
              <span className="text-[0.85rem] text-muted-foreground">{s.name ? "Can view" : "Invited"}</span>
              <Button variant="ghost" size="icon-xs" aria-label={`remove ${s.email}`} onClick={() => onUnshare(s.email)}>
                <X />
              </Button>
            </Row>
          ))}
        </div>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!email.trim()) return
            void onShare(email.trim()).then(() => setEmail(""))
          }}
        >
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@company.com" aria-label="email" />
          <Button type="submit" disabled={!email.trim()}>
            Add
          </Button>
        </form>

        <Separator />

        <div className="flex items-start gap-3">
          <Switch id="public-link" checked={!!publicUrl} onCheckedChange={onPublic} className="mt-0.5" />
          <Label htmlFor="public-link" className="flex flex-col items-start gap-0.5 font-normal">
            <span>Anyone with the link can view</span>
            <span className="text-[0.85rem] text-muted-foreground">Read-only, no account needed. Turn it off any time.</span>
          </Label>
        </div>
        {publicUrl && (
          <InputGroup className="animate-rise">
            <InputGroupInput readOnly value={publicUrl} onFocus={(e) => e.currentTarget.select()} aria-label="public link" />
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" onClick={() => void copy()} aria-label="copy link">
                {copied ? <Check className="text-primary" /> : <Copy />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Row({ name, email, children }: { name: string; email: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-border/60 py-2 last:border-none">
      <Avatar className="size-7">
        <AvatarFallback className="text-[0.7rem] font-bold">{initials(name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate">{name}</div>
        <div className="truncate text-[0.8rem] text-muted-foreground">{email}</div>
      </div>
      {children}
    </div>
  )
}
