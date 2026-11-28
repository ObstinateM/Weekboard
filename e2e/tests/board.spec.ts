import { addTask, card, expect, test } from "./fixtures"

test("groups the board, draws dependencies and saves a view", async ({ app: page }) => {
  await addTask(page, "Get the keys #infra")
  await addTask(page, "Deploy #infra")
  await card(page, "Deploy").dblclick()
  await page.getByRole("button", { name: "+ add a task it waits on" }).click()
  await page.getByPlaceholder("search tasks…").fill("Get the keys")
  await page.getByRole("option", { name: /Get the keys/ }).click()
  await expect(page.getByPlaceholder("search tasks…")).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toBeHidden()

  await page.keyboard.press("g")
  await page.keyboard.press("b")
  await expect(page).toHaveURL(/\/board$/)
  await expect(card(page, "Deploy")).toContainText("Blocked")
  await expect(page.locator('svg path[marker-end="url(#ah-open)"]')).toHaveCount(1)

  await page.keyboard.press("v")
  await expect(page.locator('[data-slot="toggle-group-item"]', { hasText: "person" })).toHaveAttribute("data-state", "on")

  await page.getByRole("button", { name: "save view" }).click()
  await page.getByLabel("view name").fill("infra")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.locator('[data-sidebar="menu-button"]').filter({ hasText: "infra" })).toBeVisible()
})

test("enters and leaves present mode", async ({ app: page }) => {
  await addTask(page, "Blocked thing !blocked")
  await page.goto("/board")
  await expect(page.getByRole("button", { name: /present/i })).toBeVisible()
  await expect(page.locator("[data-task-card]")).toHaveCount(1)
  await page.keyboard.press("p")
  await expect(page.getByRole("heading", { name: /where things stand/i })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("heading", { name: /where things stand/i })).toBeHidden()
})

test("keeps the sidebar collapsed across a reload", async ({ app: page }) => {
  const sidebar = page.locator('[data-slot="sidebar"][data-state]')
  await expect(sidebar).toHaveAttribute("data-state", "expanded")
  await page.getByRole("button", { name: "Toggle Sidebar" }).first().click()
  await expect(sidebar).toHaveAttribute("data-state", "collapsed")
  await page.reload()
  await expect(sidebar).toHaveAttribute("data-state", "collapsed")
})
