import { useQuery } from "@tanstack/react-query"
import { ArrowRight } from "lucide-react"
import { type FormEvent, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { api } from "@/lib/api"

type Mode = "signin" | "signup"

export function LoginView({ onSignedIn }: { onSignedIn: () => void }) {
  const { data: options, isPending } = useQuery({ queryKey: ["auth-options"], queryFn: () => api((c) => c.public.auth()), staleTime: Infinity })
  const [mode, setMode] = useState<Mode>("signin")
  const ret = encodeURIComponent(window.location.pathname + window.location.search)

  return (
    <div className="grid min-h-full place-items-center p-4">
      <Card className="w-full max-w-md animate-rise gap-5 rounded-lg bg-card/80 py-5 shadow-none backdrop-blur">
        <CardHeader className="gap-3 px-6">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="size-2.5 rounded-full bg-st-blocked/80" />
            <span className="size-2.5 rounded-full bg-st-waiting/80" />
            <span className="size-2.5 rounded-full bg-st-done/80" />
            <span className="ml-2 text-[0.85rem]">~/weekboard</span>
          </div>
          <div className="leading-relaxed">
            <p className="text-[1.05rem]">
              <span className="text-primary">$</span> weekboard --plan this-week
            </p>
            <p className="text-muted-foreground">
              session: <span className="text-st-waiting">none</span>
              <span className="animate-caret text-primary">_</span>
            </p>
          </div>
        </CardHeader>
        <CardContent className="px-6">
          {isPending || !options ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : (
            <FieldGroup className="gap-5">
              {options.password &&
                (options.signup ? (
                  <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)}>
                    <TabsList className="w-full">
                      <TabsTrigger value="signin">Sign in</TabsTrigger>
                      <TabsTrigger value="signup">Create account</TabsTrigger>
                    </TabsList>
                    <TabsContent value="signin" className="pt-3">
                      <PasswordForm mode="signin" onSignedIn={onSignedIn} />
                    </TabsContent>
                    <TabsContent value="signup" className="pt-3">
                      <PasswordForm mode="signup" onSignedIn={onSignedIn} />
                    </TabsContent>
                  </Tabs>
                ) : (
                  <PasswordForm mode="signin" onSignedIn={onSignedIn} />
                ))}
              {options.password && options.oidc && <FieldSeparator>or</FieldSeparator>}
              {options.oidc && (
                <Button asChild size="lg" variant={options.password ? "outline" : "default"} className="w-full justify-between">
                  <a href={`/auth/login?return=${ret}`}>
                    Continue with {options.oidc} <ArrowRight />
                  </a>
                </Button>
              )}
            </FieldGroup>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function PasswordForm({ mode, onSignedIn }: { mode: Mode; onSignedIn: () => void }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const signup = mode === "signup"

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const r = await fetch(signup ? "/auth/password/signup" : "/auth/password/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(signup ? { email, password, name } : { email, password })
      })
      if (!r.ok) {
        const body = (await r.json().catch(() => ({}))) as { message?: string }
        setError(body.message ?? "Something went wrong")
        return
      }
      onSignedIn()
    } catch {
      setError("The server did not answer. Check your connection.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {signup && (
        <Field>
          <FieldLabel htmlFor={`${mode}-name`}>Name</FieldLabel>
          <Input id={`${mode}-name`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="What people see when you share" />
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor={`${mode}-email`}>Email</FieldLabel>
        <Input id={`${mode}-email`} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${mode}-password`}>Password</FieldLabel>
        <Input
          id={`${mode}-password`}
          type="password"
          required
          minLength={signup ? 10 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={signup ? "new-password" : "current-password"}
        />
        {signup && <FieldDescription>At least 10 characters</FieldDescription>}
      </Field>
      {error && (
        <Alert variant="destructive" className="animate-rise py-2">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" size="lg" disabled={busy} className="w-full justify-between">
        {signup ? "Create account" : "Sign in"} {busy ? <Spinner /> : <ArrowRight />}
      </Button>
    </form>
  )
}
