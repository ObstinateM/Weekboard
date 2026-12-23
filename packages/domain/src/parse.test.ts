import { describe, expect, it } from "vitest"
import { addDays, filterArea, matchesFilter, parseArea, parseDay, parseLine, parseNote, tokenAt } from "./index"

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
    expect(parseDay("Thurs", today)).toBe("2026-10-01")
    expect(parseDay("weds", today)).toBe("2026-09-30")
  })
  it("does not take a word that only starts like a weekday", () => {
    for (const word of ["money", "monthly", "sunset", "friend", "mo"]) expect(parseDay(word, today)).toBeUndefined()
  })
  it("reads dates and offsets", () => {
    expect(parseDay("30/09", today)).toBe("2026-09-30")
    expect(parseDay("2026-10-12", today)).toBe("2026-10-12")
    expect(parseDay("+3", today)).toBe("2026-09-28")
    expect(parseDay("banana", today)).toBeUndefined()
  })
  it("refuses dates that do not exist", () => {
    for (const date of ["31/02", "31/04/2027", "29/02/2027", "0/10", "12/13", "2026-02-31", "2026-99-99"]) {
      expect(parseDay(date, today)).toBeUndefined()
    }
    expect(parseDay("29/02/2028", today)).toBe("2028-02-29")
    expect(parseDay("2028-02-29", today)).toBe("2028-02-29")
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
    expect(parseLine("Pay ^money ^31/02", today)).toMatchObject({ title: "Pay ^money ^31/02", day: undefined })
  })
})

describe("parseArea", () => {
  it("reads any prefix of an area", () => {
    expect(parseArea("work")).toBe("work")
    expect(parseArea("W")).toBe("work")
    expect(parseArea("pers")).toBe("personal")
    expect(parseArea("")).toBeUndefined()
    expect(parseArea("home")).toBeUndefined()
  })
})

describe("parseLine areas", () => {
  it("takes the area out of the title", () => {
    expect(parseLine("Call the plumber ~personal ^tom", today)).toMatchObject({ title: "Call the plumber", area: "personal", day: "2026-09-26" })
    expect(parseLine("Review PR ~w", today)).toMatchObject({ title: "Review PR", area: "work" })
  })
  it("leaves the area unset without a token and keeps unknown ones in the title", () => {
    expect(parseLine("Plain task", today).area).toBeUndefined()
    expect(parseLine("About ~ and ~home", today)).toMatchObject({ title: "About ~ and ~home", area: undefined })
  })
})

describe("parseLine code spans", () => {
  it("keeps tokens inside backticks in the title, spacing included", () => {
    const p = parseLine("Rename `#legacy  flag` in `a^b` #acme ^tom", today)
    expect(p.title).toBe("Rename `#legacy  flag` in `a^b`")
    expect(p.tags).toEqual(["#acme"])
    expect(p.day).toBe("2026-09-26")
  })
  it("keeps punctuation glued to a span and tolerates an unclosed one", () => {
    expect(parseLine("run `pnpm test`, then ship", today).title).toBe("run `pnpm test`, then ship")
    expect(parseLine("broken `quote #tag", today)).toMatchObject({ title: "broken `quote", tags: ["#tag"] })
  })
})

describe("tokenAt", () => {
  it("finds the token under the caret", () => {
    expect(tokenAt("Fix #ac", 7)).toEqual({ sigil: "#", query: "ac", start: 4, end: 7 })
    expect(tokenAt("Fix ^fr later", 7)).toEqual({ sigil: "^", query: "fr", start: 4, end: 7 })
    expect(tokenAt("Fix !", 5)).toEqual({ sigil: "!", query: "", start: 4, end: 5 })
    expect(tokenAt("ping @ju #x", 7)).toEqual({ sigil: "@", query: "ju", start: 5, end: 8 })
    expect(tokenAt("Fix ~wo", 7)).toEqual({ sigil: "~", query: "wo", start: 4, end: 7 })
  })
  it("ignores plain words and code spans", () => {
    expect(tokenAt("Fix it", 6)).toBeUndefined()
    expect(tokenAt("Fix `#ac", 8)).toBeUndefined()
    expect(tokenAt("Fix #a#b", 8)).toBeUndefined()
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
  const task = { title: "Deploy v2", status: "blocked" as const, area: "work" as const, tags: ["#acme"], people: ["@ops"] }
  it("matches every token", () => {
    expect(matchesFilter(task, "#ac !blo")).toBe(true)
    expect(matchesFilter(task, "#acme @julie")).toBe(false)
    expect(matchesFilter(task, "deploy")).toBe(true)
  })
  it("matches the area with ~ or area:", () => {
    expect(matchesFilter(task, "~work")).toBe(true)
    expect(matchesFilter(task, "area:work #acme")).toBe(true)
    expect(matchesFilter(task, "~personal")).toBe(false)
    expect(matchesFilter(task, "area:p")).toBe(false)
  })
})

describe("filterArea", () => {
  it("finds the area a filter keeps", () => {
    expect(filterArea("#launch ~work")).toBe("work")
    expect(filterArea("area:pers @sam")).toBe("personal")
    expect(filterArea("#launch")).toBeUndefined()
    expect(filterArea("~home")).toBeUndefined()
  })
})

describe("addDays", () => {
  it("crosses month boundaries", () => expect(addDays("2026-09-30", 1)).toBe("2026-10-01"))
})
