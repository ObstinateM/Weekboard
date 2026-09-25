import { Toaster as Sonner, type ToasterProps } from "sonner"

const Toaster = ({ ...props }: ToasterProps) => {
  const dark = typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  return (
    <Sonner
      theme={dark ? "dark" : "light"}
      className="toaster group"
      position="bottom-right"
      toastOptions={{
        classNames: {
          toast: "!font-sans !text-[0.9rem] !border-border !bg-popover !text-popover-foreground !rounded-md !shadow-none !py-2.5",
          actionButton: "!bg-primary !text-primary-foreground !rounded-sm !font-bold",
          description: "!text-muted-foreground"
        }
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)"
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
