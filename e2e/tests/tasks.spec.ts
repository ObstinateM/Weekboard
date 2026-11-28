import type { Page } from "@playwright/test"
import { addTask, card, doneToday, expect, test } from "./fixtures"

test("captures a task with tokens and plans it", async ({ app: page }) => {
  await addTask(page, "Write the release notes #launch @sam ^today")
  const c = card(page, "Write the release notes")
  await expect(c).toBeVisible()
  await expect(c).toContainText("#launch")
  await expect(c).toContainText("@sam")
  await expect(page.locator('[data-col="today-open"]')).toContainText("Write the release notes")
})

test("moves with j/k and completes with x, with undo", async ({ app: page }) => {
  await addTask(page, "First inbox task")
  await addTask(page, "Second inbox task")
  await page.keyboard.press("Escape")
  await page.keyboard.press("g")
  await page.keyboard.press("g")
  await page.keyboard.press("j")
  const selected = page.locator('[data-task-card][data-selected="true"]')
  await expect(selected).toContainText("Second inbox task")
  await page.keyboard.press("k")
  await expect(selected).toContainText("First inbox task")

  await page.keyboard.press("x")
  await expect(await doneToday(page)).toContainText("First inbox task")
  await expect(selected).toContainText("Second inbox task")
  await page.getByRole("button", { name: "undo" }).click()
  await expect(page.locator('[data-col="inbox"]')).toContainText("First inbox task")
})

test("sets a status from the status menu on click", async ({ app: page }) => {
  await addTask(page, "Needs a status")
  await card(page, "Needs a status").getByRole("button", { name: /status/ }).click()
  await page.getByRole("menuitemradio", { name: /waiting/i }).click()
  await expect(card(page, "Needs a status")).toContainText("Waiting")
})

test("opens details, edits notes, and closes by clicking outside", async ({ app: page }) => {
  await addTask(page, "Detailed task ^today")
  await card(page, "Detailed task").dblclick()
  const sheet = page.getByRole("dialog")
  await expect(sheet.getByLabel("title")).toHaveValue("Detailed task")
  await sheet.getByLabel("description").fill("remember the edge cases")
  await sheet.getByLabel("tags").click()
  await page.mouse.click(200, 450)
  await expect(sheet).toBeHidden()
  await expect(card(page, "Detailed task")).toContainText("remember the edge cases")
})

test("pushes a task to tomorrow with >", async ({ app: page }) => {
  await addTask(page, "Push me ^today")
  await card(page, "Push me").click()
  await page.keyboard.press(">")
  await expect(page.locator('section[aria-label="coming up"]')).toContainText("Push me")
})

test("ticks a carried-over task as done yesterday, from the card menu or with X", async ({ app: page }) => {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  const yesterday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  for (const title of ["Forgot to tick this", "Forgot this one too"]) {
    const r = await page.request.post("/api/tasks", { data: { today: yesterday, title, day: yesterday } })
    expect(r.ok()).toBeTruthy()
  }
  await page.reload()
  const open = page.locator('[data-col="today-open"]')
  await expect(open).toContainText("Forgot to tick this")

  await card(page, "Forgot to tick this").hover()
  await card(page, "Forgot to tick this").getByRole("button", { name: "more actions" }).click()
  await page.getByRole("menuitem", { name: /done yesterday/i }).click()
  await expect(page.getByText("done yesterday · Forgot to tick this")).toBeVisible()
  await expect(card(page, "Forgot to tick this")).toHaveCount(0)

  await card(page, "Forgot this one too").click()
  await page.keyboard.press("X")
  await expect(card(page, "Forgot this one too")).toHaveCount(0)

  await page.goto(`/history?unit=day&from=${yesterday}`)
  const done = page.locator('[data-col="history-done"]')
  await expect(done).toContainText("Forgot to tick this")
  await expect(done).toContainText("Forgot this one too")
  await expect(page.locator('[data-col="history-open"]')).toHaveCount(0)

  await card(page, "Forgot to tick this").click()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("region", { name: "activity" })).toContainText(/Done, finished on \w+ \d\d \w+/)
})

test("completes tokens while typing and renders backticks as code", async ({ app: page }) => {
  await addTask(page, "Seed a tag #launchpad")
  await page.keyboard.press("c")
  const input = page.getByRole("textbox", { name: "new task" })
  const suggestions = page.getByRole("listbox", { name: "suggestions" })

  await input.pressSequentially("Clean `rm -rf #tmp` #lau")
  await expect(suggestions.getByRole("option")).toHaveText(["#launchpad"])
  await input.press("Tab")
  await expect(input).toHaveValue("Clean `rm -rf #tmp` #launchpad ")

  await input.pressSequentially("!blo")
  await expect(suggestions.getByRole("option", { selected: true })).toHaveText("!blocked")
  await input.press("Enter")
  await expect(input).toHaveValue("Clean `rm -rf #tmp` #launchpad !blocked ")

  await input.pressSequentially("^tod")
  await expect(suggestions).toBeVisible()
  await input.press("Escape")
  await expect(suggestions).toBeHidden()
  await expect(input).toBeFocused()
  await input.pressSequentially("ay")
  await input.press("Enter")
  await expect(input).toBeHidden()

  const c = card(page, "Clean")
  await expect(c.locator("code")).toHaveText("rm -rf #tmp")
  await expect(c).toContainText("#launchpad")
  await expect(c).toContainText("Blocked")
  await expect(page.locator('[data-col="today-waiting"]')).toContainText("Clean")
})

test("edits tags and people as completed chips in the sheet", async ({ app: page }) => {
  await addTask(page, "Seed #launchpad @sam")
  await addTask(page, "Chip me")
  await card(page, "Chip me").dblclick()
  const sheet = page.getByRole("dialog")

  const tags = sheet.getByLabel("tags")
  await tags.click()
  await tags.pressSequentially("lau")
  await expect(page.getByRole("option", { name: "#launchpad" })).toBeVisible()
  await tags.press("Enter")
  await tags.pressSequentially("fresh ")
  const chips = sheet.getByRole("toolbar")
  await expect(chips.first()).toContainText("#launchpad")
  await expect(chips.first()).toContainText("#fresh")
  await tags.pressSequentially("lau")
  await expect(page.getByRole("option", { name: "#launchpad" })).toBeHidden()
  await tags.press("Backspace")
  await tags.press("Backspace")
  await tags.press("Backspace")
  await tags.press("Backspace")
  await expect(chips.first()).not.toContainText("#fresh")
  await tags.pressSequentially("fresh ")

  const people = sheet.getByLabel("people")
  await people.click()
  await people.pressSequentially("sa")
  await page.getByRole("option", { name: "@sam" }).click()
  await expect(chips.last()).toContainText("@sam")

  await people.pressSequentially("x")
  await page.keyboard.press("Escape")
  await expect(sheet).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toBeHidden()

  const c = card(page, "Chip me")
  await expect(c).toContainText("#launchpad")
  await expect(c).toContainText("#fresh")
  await expect(c).toContainText("@sam")
})

test("puts started work first, and walks between today and the side column with h and l", async ({ app: page }) => {
  await addTask(page, "Write the brief ^today")
  await addTask(page, "Review the deck ^today")
  await addTask(page, "Inbox thing")
  const started = page.locator('[data-col="today-doing"]')
  await expect(started).toHaveCount(0)

  await card(page, "Review the deck").hover()
  await card(page, "Review the deck").getByRole("button", { name: "Start" }).click()
  await expect(started).toContainText("Review the deck")
  await expect(page.locator('[data-col="today-open"]')).not.toContainText("Review the deck")

  await card(page, "Write the brief").click()
  await page.keyboard.press("l")
  await expect(page.locator('[data-task-card][data-selected="true"]')).toContainText("Inbox thing")
  await page.keyboard.press("h")
  await expect(page.locator('[data-task-card][data-selected="true"]')).not.toContainText("Inbox thing")

  await card(page, "Review the deck").hover()
  await card(page, "Review the deck").getByRole("button", { name: "Pause" }).click()
  await expect(started).toHaveCount(0)
})

for (const [how, close] of [
  ["escape", (page: Page) => page.keyboard.press("Escape")],
  ["the close button", (page: Page) => page.getByRole("dialog").getByRole("button", { name: "close" }).click()],
  ["a click outside", (page: Page) => page.mouse.click(200, 450)]
] as const) {
  test(`saves notes still being typed when the sheet closes with ${how}`, async ({ app: page }) => {
    await addTask(page, "Quick notes ^today")
    await card(page, "Quick notes").dblclick()
    const sheet = page.getByRole("dialog")
    await sheet.getByLabel("description").fill("typed and gone")
    await close(page)
    await expect(sheet).toBeHidden()
    await expect(card(page, "Quick notes")).toContainText("typed and gone")
    await page.reload()
    await card(page, "Quick notes").dblclick()
    await expect(page.getByRole("dialog").getByRole("button", { name: "edit description" })).toHaveText("typed and gone")
  })
}

test("renders the description, ticks its steps and counts them on the card", async ({ app: page }) => {
  await addTask(page, "Ship the migration ^today")
  await card(page, "Ship the migration").dblclick()
  const sheet = page.getByRole("dialog")
  await sheet.getByLabel("description").fill("Move the **invoices**.\n- [x] backfill\n- [ ] run on staging")
  await sheet.getByRole("textbox", { name: "title" }).click()
  const rendered = sheet.getByRole("button", { name: "edit description" })
  await expect(rendered.locator("strong")).toHaveText("invoices")
  await expect(sheet).toContainText("1 of 2 steps")
  await sheet.getByRole("checkbox", { name: "run on staging" }).click()
  await expect(sheet).toContainText("2 of 2 steps")
  await page.keyboard.press("Escape")
  await expect(card(page, "Ship the migration")).toContainText("2/2")
  await expect(card(page, "Ship the migration")).toContainText("Move the invoices")
})
