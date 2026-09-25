import { describe, expect, it } from "vitest"
import { addDays, matchesFilter, parseDay, parseLine, parseNote } from "./index"

const today = "2026-09-25"

describe("parseDay", () => {
  it("reads relative words", () => {
    expect(parseDay("today", today)).toBe(today)
    expect(parseDay("tom", today)).toBe("2026-09-26")
    expect(parseDay("inbox", today)).toBeNull()
  })
  it("reads weekdays as the next occurrence, today included", () => {
    expect(parseDay("fri", today)).toBe(today)
    expect(parseDay("mon", today)).toBe("2026-09-28")
    expect(parseDay("thursday", today)).toBe("2026-10-01")
  })
  it("reads dates and offsets", () => {
    expect(parseDay("30/09", today)).toBe("2026-09-30")
    expect(parseDay("2026-10-12", today)).toBe("2026-10-12")
    expect(parseDay("+3", today)).toBe("2026-09-28")
    expect(parseDay("banana", today)).toBeUndefined()
  })
})

describe("parseLine", () => {
  it("splits tokens from the title", () => {
    expect(parseLine("Fix OAuth #Acme @julie ^tom !blocked", today)).toEqual({
      title: "Fix OAuth",
      tags: ["#acme"],
      people: ["@julie"],
      day: "2026-09-26",
      status: "blocked"
    })
  })
  it("keeps unknown carets and bangs in the title", () => {
    const p = parseLine("Ship it ^soon !now", today)
    expect(p.title).toBe("Ship it ^soon !now")
    expect(p.day).toBeUndefined()
    expect(p.status).toBeUndefined()
  })
})

describe("parseNote", () => {
  it("extracts decisions, actions and mentions", () => {
    const n = parseNote("Sync with @julie #acme\n! Go Postgres\n> Draft schema ^fri\n>not an action\n>  ", today)
    expect(n.decisions).toEqual(["Go Postgres"])
    expect(n.actions).toEqual(["Draft schema ^fri"])
    expect(n.tags).toEqual(["#acme"])
    expect(n.people).toEqual(["@julie"])
  })
})

describe("matchesFilter", () => {
  const task = { title: "Deploy v2", status: "blocked" as const, tags: ["#acme"], people: ["@ops"] }
  it("matches every token", () => {
    expect(matchesFilter(task, "#ac !blo")).toBe(true)
    expect(matchesFilter(task, "#acme @julie")).toBe(false)
    expect(matchesFilter(task, "deploy")).toBe(true)
  })
})

describe("addDays", () => {
  it("crosses month boundaries", () => expect(addDays("2026-09-30", 1)).toBe("2026-10-01"))
})
