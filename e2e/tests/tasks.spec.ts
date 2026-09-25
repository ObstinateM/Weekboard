import { addTask, card, expect, test } from "./fixtures"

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
  await expect(page.locator('[data-col="done"]')).toContainText("First inbox task")
  await expect(selected).toContainText("Second inbox task")
  await page.getByRole("button", { name: "undo" }).click()
  await expect(page.locator('[data-col="inbox"]')).toContainText("First inbox task")
})

test("sets a status from the status menu on click", async ({ app: page }) => {
  await addTask(page, "Needs a status")
  await card(page, "Needs a status").getByRole("button", { name: /status/ }).click()
  await page.getByRole("menuitemradio", { name: /waiting/ }).click()
  await expect(card(page, "Needs a status")).toContainText("waiting")
})

test("opens details, edits notes, and closes by clicking outside", async ({ app: page }) => {
  await addTask(page, "Detailed task")
  await card(page, "Detailed task").dblclick()
  const sheet = page.getByRole("dialog")
  await expect(sheet.getByLabel("title")).toHaveValue("Detailed task")
  await sheet.getByLabel("notes").fill("remember the edge cases")
  await sheet.getByLabel("tags").click()
  await page.mouse.click(200, 450)
  await expect(sheet).toBeHidden()
  await expect(card(page, "Detailed task").getByLabel("has notes")).toBeVisible()
})

test("pushes a task to tomorrow with >", async ({ app: page }) => {
  await addTask(page, "Push me ^today")
  await card(page, "Push me").click()
  await page.keyboard.press(">")
  await expect(page.locator('section[aria-label="upcoming"]')).toContainText("Push me")
})
