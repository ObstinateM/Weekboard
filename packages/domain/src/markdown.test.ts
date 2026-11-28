import { describe, expect, it } from "vitest"
import { countSteps, parseBlocks, plainText, toggleStep } from "./index"

const doc = `Move invoices to the **new** schema.

- [x] Write the backfill
- [ ] Run on staging
- check \`totals\`

1. first
2. second
## Rollback
keep the old table
for two weeks`

describe("parseBlocks", () => {
  it("splits paragraphs, steps, bullets, numbered lists and headings, keeping source lines", () => {
    expect(parseBlocks(doc)).toEqual([
      { kind: "paragraph", text: "Move invoices to the **new** schema." },
      {
        kind: "bullets",
        items: [
          { text: "Write the backfill", line: 2, checked: true },
          { text: "Run on staging", line: 3, checked: false },
          { text: "check `totals`", line: 4, checked: null }
        ]
      },
      { kind: "numbers", items: [{ text: "first", line: 6, checked: null }, { text: "second", line: 7, checked: null }] },
      { kind: "heading", text: "Rollback" },
      { kind: "paragraph", text: "keep the old table\nfor two weeks" }
    ])
  })
  it("reads plain text from before markdown as paragraphs", () => {
    expect(parseBlocks("remember the edge cases")).toEqual([{ kind: "paragraph", text: "remember the edge cases" }])
    expect(parseBlocks("")).toEqual([])
  })
})

describe("steps", () => {
  it("counts ticked steps", () => {
    expect(countSteps(doc)).toEqual({ done: 1, total: 2 })
    expect(countSteps("no steps here")).toEqual({ done: 0, total: 0 })
  })
  it("ticks and unticks a step on its line, and nothing else", () => {
    const ticked = toggleStep(doc, 3)
    expect(countSteps(ticked)).toEqual({ done: 2, total: 2 })
    expect(toggleStep(ticked, 2).split("\n")[2]).toBe("- [ ] Write the backfill")
    expect(toggleStep(doc, 0)).toBe(doc)
  })
})

describe("plainText", () => {
  it("flattens the description for a one-line preview", () => {
    expect(plainText("Read [the doc](https://x.test) **now**\n- [ ] step one")).toBe("Read the doc now · step one")
  })
})
