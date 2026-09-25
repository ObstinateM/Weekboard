import { useRef, useState } from "react"
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor
} from "@/components/ui/combobox"
import { cn } from "@/lib/utils"

const TOKEN_BODY = /^[\p{L}\p{N}_\-/.]+$/u

interface Props {
  id: string
  sigil: "#" | "@"
  value: ReadonlyArray<string>
  known: ReadonlyArray<string>
  onChange: (value: Array<string>) => void
  placeholder: string
  container: HTMLElement | null
  tokenClassName?: string
}

// Several #tags or @people as chips, completed from the ones already in use.
export function TokenField({ id, sigil, value, known, onChange, placeholder, container, tokenClassName }: Props) {
  const [query, setQuery] = useState("")
  // Changes land in the query cache asynchronously; quick successive edits build on the last one sent.
  const latest = useRef(value)
  const seen = useRef(value)
  if (seen.current !== value) {
    seen.current = value
    latest.current = value
  }
  const anchor = useComboboxAnchor()
  const body = query.trim().replace(/^[#@]/, "").toLowerCase()
  const typed = TOKEN_BODY.test(body) ? `${sigil}${body}` : undefined
  const creatable = typed && !known.includes(typed) && !value.includes(typed) ? typed : undefined
  // Selected values stay out of the list so Enter never unselects one; chips remove them.
  const unused = known.filter((k) => !value.includes(k))
  const items = creatable ? [...unused, creatable] : unused

  const commit = (next: Array<string>) => {
    latest.current = next
    onChange(next)
    setQuery("")
  }
  const add = (token: string) => {
    if (latest.current.includes(token)) setQuery("")
    else commit([...latest.current, token])
  }

  return (
    <Combobox
      multiple
      autoHighlight
      items={items}
      value={[...value]}
      onValueChange={commit}
      inputValue={query}
      onInputValueChange={setQuery}
    >
      <ComboboxChips ref={anchor} className="min-h-9 dark:bg-transparent">
        <ComboboxValue>
          {(selected: Array<string>) =>
            selected.map((t) => (
              <ComboboxChip key={t} className={cn("h-6 text-[0.9rem]", tokenClassName)}>
                {t}
              </ComboboxChip>
            ))
          }
        </ComboboxValue>
        <ComboboxChipsInput
          id={id}
          placeholder={value.length ? "" : placeholder}
          spellCheck={false}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === ",") && typed) {
              e.preventDefault()
              add(typed)
            }
          }}
          onBlur={(e) => {
            if (typed && !(e.relatedTarget instanceof Element && e.relatedTarget.closest("[data-slot=combobox-content]"))) add(typed)
          }}
        />
      </ComboboxChips>
      <ComboboxContent anchor={anchor} container={container}>
        <ComboboxEmpty>type a name to add it</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item} className="text-[0.95rem]">
              {item === creatable ? (
                <>
                  <span className="text-muted-foreground">add</span>
                  <span className={tokenClassName}>{item}</span>
                </>
              ) : (
                <span className={tokenClassName}>{item}</span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
